"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = void 0;
var app_error_js_1 = require("../lib/app-error.js");
var errorHandler = function (error, _req, res, _next) {
    if ((error === null || error === void 0 ? void 0 : error.name) === "ZodError")
        return res.status(422).json({ error: "Invalid request", details: error.issues });
    var status = error instanceof app_error_js_1.AppError ? error.statusCode : 500;
    if (status >= 500)
        console.error(error);
    return res.status(status).json({ error: status >= 500 ? "Internal server error" : error.message });
};
exports.errorHandler = errorHandler;
