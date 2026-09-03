import { Router, type IRouter } from "express";
import healthRouter from "./health";
import dukeProxyRouter from "./duke-proxy";

const router: IRouter = Router();

router.use(healthRouter);
router.use(dukeProxyRouter);

export default router;
