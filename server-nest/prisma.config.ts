import { defineConfig } from "prisma/config";
import { databaseSettings } from "./src/shared/database-url";

// `prisma generate` needs no database: only commands that connect read DATABASE_URL.
const url = process.env.DATABASE_URL ? databaseSettings().url : undefined;

export default defineConfig({
    schema: "prisma/schema.prisma",
    ...(url ? { datasource: { url } } : {}),
});
