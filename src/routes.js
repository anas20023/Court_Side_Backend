"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.router = void 0;
var express_1 = require("express");
var court_routes_js_1 = require("./modules/court/court.routes.js");
var user_routes_js_1 = require("./modules/user/user.routes.js");
exports.router = (0, express_1.Router)();
exports.router.use("/courts", court_routes_js_1.courtRouter);
exports.router.use("/users", user_routes_js_1.userRouter);
