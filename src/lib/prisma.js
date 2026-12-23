"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
var client_js_1 = require("../generated/prisma/client.js");
var adapter_pg_1 = require("@prisma/adapter-pg");
var env_js_1 = require("../config/env.js");
var globalForPrisma = globalThis;
exports.prisma = (_a = globalForPrisma.prisma) !== null && _a !== void 0 ? _a : new client_js_1.PrismaClient({ adapter: new adapter_pg_1.PrismaPg({ connectionString: env_js_1.env.DATABASE_URL }) });
if (process.env.NODE_ENV !== "production")
    globalForPrisma.prisma = exports.prisma;
