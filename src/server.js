"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
var app_js_1 = require("./app.js");
var env_js_1 = require("./config/env.js");
app_js_1.app.listen(env_js_1.env.PORT, function () { return console.log("CourtSide API listening on port ".concat(env_js_1.env.PORT)); });
