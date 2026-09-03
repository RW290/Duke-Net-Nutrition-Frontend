import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
const productionOrigin = "https://duke-nutrition-tracker.replit.app";
const developmentOrigin = process.env["REPLIT_DEV_DOMAIN"]
  ? `https://${process.env["REPLIT_DEV_DOMAIN"].replace(/^https?:\/\//, "")}`
  : undefined;
const allowedOrigin = (origin: string | undefined): boolean =>
  !origin ||
  origin === productionOrigin ||
  origin === developmentOrigin;

app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      callback(null, allowedOrigin(origin) ? origin ?? true : false);
    },
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
