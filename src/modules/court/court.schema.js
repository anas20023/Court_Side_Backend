"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.courtUpdateSchema = exports.courtCreateSchema = void 0;
var zod_1 = require("zod");
var text = function (max) { return zod_1.z.string().trim().min(1).max(max); };
exports.courtCreateSchema = zod_1.z.object({ name: text(120), area: text(120), address: text(300), description: zod_1.z.string().trim().max(5000).default(""), surface: zod_1.z.string().trim().max(80).default(""), priceMinor: zod_1.z.number().int().nonnegative().max(100000000), currency: zod_1.z.string().regex(/^[A-Z]{3}$/).default("BDT"), isActive: zod_1.z.boolean().default(true) });
exports.courtUpdateSchema = exports.courtCreateSchema.partial();
