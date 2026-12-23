"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
require("dotenv/config");
var zod_1 = require("zod");
var schema = zod_1.z.object({
    PORT: zod_1.z.coerce.number().int().positive().default(5000),
    DATABASE_URL: zod_1.z.string().url(),
    CLIENT_URL: zod_1.z.string().url(),
    AUTH_JWKS_URL: zod_1.z.string().url().default("http://localhost:3000/api/auth/jwks"),
    SMTP_HOST: zod_1.z.string().optional(), SMTP_PORT: zod_1.z.coerce.number().int().positive().default(587),
    SMTP_USER: zod_1.z.string().optional(), SMTP_PASSWORD: zod_1.z.string().optional(), MAIL_FROM: zod_1.z.string().email().optional(),
});
exports.env = schema.parse(process.env);
