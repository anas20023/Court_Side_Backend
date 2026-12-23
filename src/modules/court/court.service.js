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
exports.deleteCourt = exports.updateCourt = exports.createCourt = exports.getCourt = exports.listCourts = void 0;
var prisma_js_1 = require("../../lib/prisma.js");
var app_error_js_1 = require("../../lib/app-error.js");
var listCourts = function (q, area) { return prisma_js_1.prisma.court.findMany({ where: __assign(__assign({ isActive: true }, (area && area !== "all" ? { area: area } : {})), (q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { area: { contains: q, mode: "insensitive" } }, { address: { contains: q, mode: "insensitive" } }] } : {})), orderBy: { createdAt: "desc" }, include: { provider: { select: { id: true, name: true } } } }); };
exports.listCourts = listCourts;
var getCourt = function (id) { return __awaiter(void 0, void 0, void 0, function () { var court; return __generator(this, function (_a) {
    switch (_a.label) {
        case 0: return [4 /*yield*/, prisma_js_1.prisma.court.findUnique({ where: { id: id }, include: { provider: { select: { id: true, name: true } } } })];
        case 1:
            court = _a.sent();
            if (!court)
                throw new app_error_js_1.AppError(404, "Court not found");
            return [2 /*return*/, court];
    }
}); }); };
exports.getCourt = getCourt;
var createCourt = function (providerId, data) { return prisma_js_1.prisma.court.create({ data: __assign(__assign({}, data), { providerId: providerId }) }); };
exports.createCourt = createCourt;
var updateCourt = function (id, providerId, data, isAdmin) { return __awaiter(void 0, void 0, void 0, function () { var court; return __generator(this, function (_a) {
    switch (_a.label) {
        case 0: return [4 /*yield*/, prisma_js_1.prisma.court.findUnique({ where: { id: id }, select: { providerId: true } })];
        case 1:
            court = _a.sent();
            if (!court)
                throw new app_error_js_1.AppError(404, "Court not found");
            if (!isAdmin && court.providerId !== providerId)
                throw new app_error_js_1.AppError(403, "You do not own this court");
            return [2 /*return*/, prisma_js_1.prisma.court.update({ where: { id: id }, data: data })];
    }
}); }); };
exports.updateCourt = updateCourt;
var deleteCourt = function (id, providerId, isAdmin) { return __awaiter(void 0, void 0, void 0, function () { var court; return __generator(this, function (_a) {
    switch (_a.label) {
        case 0: return [4 /*yield*/, prisma_js_1.prisma.court.findUnique({ where: { id: id }, select: { providerId: true } })];
        case 1:
            court = _a.sent();
            if (!court)
                throw new app_error_js_1.AppError(404, "Court not found");
            if (!isAdmin && court.providerId !== providerId)
                throw new app_error_js_1.AppError(403, "You do not own this court");
            return [2 /*return*/, prisma_js_1.prisma.court.delete({ where: { id: id } })];
    }
}); }); };
exports.deleteCourt = deleteCourt;
