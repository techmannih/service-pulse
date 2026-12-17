import { writeFileSync } from "node:fs";
import { load } from "./data.js";

writeFileSync("docs/api/usage.json", JSON.stringify(load(), null, 2) + "\n");
