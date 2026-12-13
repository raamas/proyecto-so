// ============================================================================
// Inicialización del esquema y carga masiva de datos semilla.
// ----------------------------------------------------------------------------
// Datos objetivo:
//   - 50.000 clientes
//   - 5.000 productos
//   - 500.000 pedidos
//   - 1.000.000 de líneas de pedido
//
// Todo se genera con generate_series para que la carga sea rápida y no haya
// que subir un CSV. La operación es idempotente: si ya está cargado, no
// vuelve a insertar (salvo que se pida { force: true }).
//
// IMPORTANTE: el proceso completo puede tardar entre 30 s y 2 min según el
// disco y la CPU de la máquina.
// ============================================================================

import type { PoolClient } from 'pg';
import { getPool } from './db';

const TARGET = {
  customers: 50_000,
  products: 5_000,
  orders: 500_000,
  orderItems: 1_000_000,
} as const;

const ADVISORY_LOCK_KEY = 738_271;

export interface SetupCounts {
  customers: number;
  products: number;
  orders: number;
  orderItems: number;
  stressLogs: number;
}

export interface SetupResult {
  seeded: boolean;
  durationMs: number;
  counts: SetupCounts;
  message: string;
}

const globalForSetup = globalThis as unknown as {
  __stressSetupPromise?: Promise<SetupResult>;
};

/**
 * Evita que dos peticiones HTTP disparen dos cargas masivas a la vez.
 * Si ya hay una en curso, la segunda espera la misma promesa.
 */
export function initializeDatabase(force = false): Promise<SetupResult> {
  if (globalForSetup.__stressSetupPromise) {
    return globalForSetup.__stressSetupPromise;
  }

  const promise = runSetup(force).finally(() => {
    globalForSetup.__stressSetupPromise = undefined;
  });

  globalForSetup.__stressSetupPromise = promise;
  return promise;
}

async function runSetup(force: boolean): Promise<SetupResult> {
  const startedAt = performance.now();
  const client = await getPool().connect();
  let locked = false;

  try {
    // Lock de asesoría: válido incluso si hay varias instancias de la app.
    const lock = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1)::boolean AS locked',
      [ADVISORY_LOCK_KEY],
    );
    locked = lock.rows[0]?.locked === true;

    if (!locked) {
      throw new Error(
        'Ya hay una inicialización de datos en curso. Espera a que termine.',
      );
    }

    await ensureExtension(client);

    const existing = await getCountsSafe(client);
    const ready =
      existing !== null &&
      existing.customers >= TARGET.customers &&
      existing.products >= TARGET.products &&
      existing.orders >= TARGET.orders &&
      existing.orderItems >= TARGET.orderItems;

    if (ready && !force) {
      return {
        seeded: false,
        durationMs: round(performance.now() - startedAt),
        counts: existing,
        message:
          'Los datos ya estaban cargados. Usa { "force": true } para regenerarlos.',
      };
    }

    await client.query('BEGIN');

    try {
      await createTables(client);

      // Si hay datos viejos o parciales, se limpia todo. RESTART IDENTITY
      // reinicia las secuencias (ids desde 1).
      await client.query(
        'TRUNCATE customers, products, orders, order_items, stress_logs RESTART IDENTITY CASCADE',
      );

      await seedCustomers(client);
      await seedProducts(client);
      await seedOrders(client);
      await seedOrderItems(client);

      // Los índices se crean DESPUÉS de insertar: es mucho más rápido que
      // mantenerlos durante 1.5 millones de inserciones.
      await createIndexes(client);

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    // ANALYZE fuera de la transacción: actualiza estadísticas para el planner.
    await client.query('ANALYZE customers');
    await client.query('ANALYZE products');
    await client.query('ANALYZE orders');
    await client.query('ANALYZE order_items');
    await client.query('ANALYZE stress_logs');

    const counts = await getCounts(client);

    return {
      seeded: true,
      durationMs: round(performance.now() - startedAt),
      counts,
      message: 'Esquema creado y datos semilla cargados correctamente.',
    };
  } finally {
    if (locked) {
      await client
        .query('SELECT pg_advisory_unlock($1)', [ADVISORY_LOCK_KEY])
        .catch(() => undefined);
    }
    client.release();
  }
}

// ============================================================================
// DDL
// ============================================================================

async function ensureExtension(client: PoolClient): Promise<void> {
  try {
    await client.query('CREATE EXTENSION IF NOT EXISTS pg_stat_statements');
  } catch (error) {
    // En un PostgreSQL gestionado sin superusuario podría fallar. No es
    // crítico para el laboratorio: solo se pierde pg_stat_statements.
    console.warn(
      '[setup] no se pudo crear pg_stat_statements:',
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function createTables(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS customers (
      id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      name       text NOT NULL,
      email      text NOT NULL,
      city       text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS products (
      id       bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      name     text NOT NULL,
      category text NOT NULL,
      price    numeric(12,2) NOT NULL CHECK (price >= 0),
      stock    integer NOT NULL DEFAULT 0 CHECK (stock >= 0)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id          bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      customer_id bigint NOT NULL REFERENCES customers(id),
      status      text NOT NULL,
      total       numeric(12,2) NOT NULL DEFAULT 0,
      created_at  timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      order_id   bigint NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id bigint NOT NULL REFERENCES products(id),
      quantity   integer NOT NULL CHECK (quantity > 0),
      unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0)
    );

    CREATE TABLE IF NOT EXISTS stress_logs (
      id         bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      source     text NOT NULL,
      payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );
  `);
}

async function createIndexes(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS customers_email_idx
      ON customers (email);
    CREATE INDEX IF NOT EXISTS customers_city_idx
      ON customers (city);

    CREATE INDEX IF NOT EXISTS products_category_idx
      ON products (category);

    CREATE INDEX IF NOT EXISTS orders_customer_idx
      ON orders (customer_id);
    CREATE INDEX IF NOT EXISTS orders_created_idx
      ON orders (created_at);
    CREATE INDEX IF NOT EXISTS orders_status_idx
      ON orders (status);

    CREATE INDEX IF NOT EXISTS order_items_order_idx
      ON order_items (order_id);
    CREATE INDEX IF NOT EXISTS order_items_product_idx
      ON order_items (product_id);

    CREATE INDEX IF NOT EXISTS stress_logs_created_idx
      ON stress_logs (created_at);
    CREATE INDEX IF NOT EXISTS stress_logs_source_idx
      ON stress_logs (source);
  `);
}

// ============================================================================
// Datos semilla
// ============================================================================

async function seedCustomers(client: PoolClient): Promise<void> {
  const { rowCount } = await client.query(`
    INSERT INTO customers (name, email, city, created_at)
    SELECT
      'Cliente ' || g,
      'cliente' || g || '@example.com',
      (ARRAY[
        'Cali','Bogotá','Medellín','Palmira','Yumbo',
        'Buenaventura','Tuluá','Cartago','Buga','Jamundí'
      ])[1 + (g % 10)],
      now() - ((g % 365) * interval '1 day')
    FROM generate_series(1, 50000) AS g
  `);

  console.log(`[setup] customers: ${rowCount ?? 0}`);
}

async function seedProducts(client: PoolClient): Promise<void> {
  const { rowCount } = await client.query(`
    INSERT INTO products (name, category, price, stock)
    SELECT
      'Producto ' || g,
      (ARRAY[
        'Tecnología','Hogar','Ropa','Deportes',
        'Juguetes','Libros','Belleza','Automóvil'
      ])[1 + (g % 8)],
      round((10 + random() * 490)::numeric, 2),
      100 + (g % 500)
    FROM generate_series(1, 5000) AS g
  `);

  console.log(`[setup] products: ${rowCount ?? 0}`);
}

async function seedOrders(client: PoolClient): Promise<void> {
  const { rowCount } = await client.query(`
    INSERT INTO orders (customer_id, status, total, created_at)
    SELECT
      1 + (g % 50000),
      (ARRAY[
        'pending','paid','shipped','delivered','cancelled'
      ])[1 + (g % 5)],
      round((5 + random() * 995)::numeric, 2),
      now()
        - ((g % 730) * interval '1 day')
        - ((g % 86400) * interval '1 second')
    FROM generate_series(1, 500000) AS g
  `);

  console.log(`[setup] orders: ${rowCount ?? 0}`);
}

async function seedOrderItems(client: PoolClient): Promise<void> {
  const { rowCount } = await client.query(`
    INSERT INTO order_items (order_id, product_id, quantity, unit_price)
    SELECT
      1 + (g % 500000),
      1 + ((g * 7) % 5000),
      1 + (g % 5),
      round((5 + random() * 295)::numeric, 2)
    FROM generate_series(1, 1000000) AS g
  `);

  console.log(`[setup] order_items: ${rowCount ?? 0}`);
}

// ============================================================================
// Conteos
// ============================================================================

async function getCountsSafe(
  client: PoolClient,
): Promise<SetupCounts | null> {
  try {
    return await getCounts(client);
  } catch {
    // Las tablas todavía no existen.
    return null;
  }
}

type CountsRow = {
  customers: number;
  products: number;
  orders: number;
  orderItems: number;
  stressLogs: number;
};

async function getCounts(client: PoolClient): Promise<SetupCounts> {
  const { rows } = await client.query<CountsRow>(`
    SELECT
      (SELECT count(*) FROM customers)::int   AS customers,
      (SELECT count(*) FROM products)::int    AS products,
      (SELECT count(*) FROM orders)::int      AS orders,
      (SELECT count(*) FROM order_items)::int AS "orderItems",
      (SELECT count(*) FROM stress_logs)::int AS "stressLogs"
  `);

  return (
    rows[0] ?? {
      customers: 0,
      products: 0,
      orders: 0,
      orderItems: 0,
      stressLogs: 0,
    }
  );
}

export async function readCounts(): Promise<SetupCounts> {
  const client = await getPool().connect();
  try {
    return await getCounts(client);
  } finally {
    client.release();
  }
}

function round(value: number): number {
  return Math.round(value);
}
