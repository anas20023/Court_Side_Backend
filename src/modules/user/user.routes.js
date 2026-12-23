"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.userRouter = void 0;
var express_1 = require("express");
var zod_1 = require("zod");
var prisma_js_1 = require("../../lib/prisma.js");
var auth_js_1 = require("../../middlewares/auth.js");
var app_error_js_1 = require("../../lib/app-error.js");
var mailer_js_1 = require("../../lib/mailer.js");
exports.userRouter = (0, express_1.Router)();
var applicationSchema = zod_1.z.object({ location: zod_1.z.string().trim().min(2).max(160), phoneNumber: zod_1.z.string().trim().min(7).max(30), email: zod_1.z.string().email().max(320), descriptionMarkdown: zod_1.z.string().trim().min(10).max(10000) });
exports.userRouter.post("/provider-applications", auth_js_1.requireAuth, function (req, res) { return __awaiter(void 0, void 0, void 0, function () {
    var data, existing, application;
    return __generator(this, function (_a) {
        switch (_a.label) {
            case 0:
                data = applicationSchema.parse(req.body);
                return [4 /*yield*/, prisma_js_1.prisma.providerInterest.findUnique({ where: { userId: req.user.id } })];
            case 1:
                existing = _a.sent();
                if ((existing === null || existing === void 0 ? void 0 : existing.status) === "PENDING")
                    throw new app_error_js_1.AppError(409, "An application is already pending");
                return [4 /*yield*/, prisma_js_1.prisma.providerInterest.upsert({ where: { userId: req.user.id }, create: __assign(__assign({}, data), { userId: req.user.id }), update: __assign(__assign({}, data), { status: "PENDING", reviewedAt: null, rejectionReason: null }) })];
            case 2:
                application = _a.sent();
                res.status(201).json(application);
                return [2 /*return*/];
        }
    });
}); });
exports.userRouter.get("/provider-applications/me", auth_js_1.requireAuth, function (req, res) { return __awaiter(void 0, void 0, void 0, function () { var _a, _b; return __generator(this, function (_c) {
    switch (_c.label) {
        case 0:
            _b = (_a = res).json;
            return [4 /*yield*/, prisma_js_1.prisma.providerInterest.findUnique({ where: { userId: req.user.id } })];
        case 1: return [2 /*return*/, _b.apply(_a, [_c.sent()])];
    }
}); }); });
exports.userRouter.get("/provider-applications", auth_js_1.requireAuth, (0, auth_js_1.requireRole)("admin"), function (req, res) { return __awaiter(void 0, void 0, void 0, function () { var _a, _b; return __generator(this, function (_c) {
    switch (_c.label) {
        case 0:
            _b = (_a = res).json;
            return [4 /*yield*/, prisma_js_1.prisma.providerInterest.findMany({ orderBy: { createdAt: "desc" }, include: { user: { select: { id: true, name: true, email: true } } } })];
        case 1: return [2 /*return*/, _b.apply(_a, [_c.sent()])];
    }
}); }); });
exports.userRouter.patch("/provider-applications/:id", auth_js_1.requireAuth, (0, auth_js_1.requireRole)("admin"), function (req, res) { return __awaiter(void 0, void 0, void 0, function () {
    var data, application;
    var _a;
    return __generator(this, function (_b) {
        switch (_b.label) {
            case 0:
                data = zod_1.z.object({ status: zod_1.z.enum(["APPROVED", "REJECTED"]), rejectionReason: zod_1.z.string().trim().max(1000).optional() }).parse(req.body);
                if (data.status === "REJECTED" && !data.rejectionReason)
                    throw new app_error_js_1.AppError(422, "A rejection reason is required");
                return [4 /*yield*/, prisma_js_1.prisma.providerInterest.update({ where: { id: req.params.id }, data: { status: data.status, rejectionReason: (_a = data.rejectionReason) !== null && _a !== void 0 ? _a : null, reviewedAt: new Date() }, include: { user: { select: { id: true, name: true, email: true } } } })];
            case 1:
                application = _b.sent();
                if (!(data.status === "APPROVED")) return [3 /*break*/, 3];
                return [4 /*yield*/, prisma_js_1.prisma.user.update({ where: { id: application.userId }, data: { role: "provider" } })];
            case 2:
                _b.sent();
                _b.label = 3;
            case 3: return [4 /*yield*/, (0, mailer_js_1.sendProviderDecisionEmail)(application.user.email, application.user.name, data.status, data.rejectionReason)];
            case 4:
                _b.sent();
                res.json(application);
                return [2 /*return*/];
        }
    });
}); });
