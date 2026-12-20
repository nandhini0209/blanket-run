import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import { authSchema } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required. Configure a MySQL-compatible database using .env.example for local development.");
}

export const pool = mysql.createPool(databaseUrl);

export const db = drizzle(pool, { schema: authSchema, mode: "default" });

export async function queryRows<T = Record<string, unknown>>(sql: string, values: unknown[] = []): Promise<T[]> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(sql, values);
  return rows as unknown as T[];
}

export async function execute(sql: string, values: unknown[] = []): Promise<mysql.ResultSetHeader> {
  const [result] = await pool.execute<mysql.ResultSetHeader>(sql, values as any[]);
  return result;
}

export function newId(prefix?: string): string {
  const value = crypto.randomUUID();
  return prefix ? `${prefix}_${value}` : value;
}
