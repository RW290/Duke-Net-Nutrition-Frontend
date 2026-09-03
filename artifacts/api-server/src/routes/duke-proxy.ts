import { Router, type IRouter, type Request } from "express";

const router: IRouter = Router();
const upstreamBaseUrl = process.env["DUKE_API_BASE_URL"]?.replace(/\/+$/, "");

const forwardedHeaders = (request: Request) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (
      value == null ||
      ["connection", "content-length", "host"].includes(name.toLowerCase())
    ) {
      continue;
    }
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  return headers;
};

router.use(async (req, res): Promise<void> => {
  if (!upstreamBaseUrl) {
    req.log.error("Duke API upstream is not configured");
    res.status(503).json({ error: "The Duke API backend is not configured." });
    return;
  }

  const target = new URL(req.url, `${upstreamBaseUrl}/`);
  const methodHasBody = !["GET", "HEAD"].includes(req.method);
  const body = methodHasBody
    ? typeof req.body === "string"
      ? req.body
      : JSON.stringify(req.body ?? {})
    : undefined;

  try {
    const response = await fetch(target, {
      method: req.method,
      headers: forwardedHeaders(req),
      body,
    });
    const responseBody = await response.arrayBuffer();
    const contentType = response.headers.get("content-type");
    if (contentType) res.setHeader("content-type", contentType);
    res.status(response.status).send(Buffer.from(responseBody));
  } catch (error) {
    req.log.error({ err: error, path: req.path }, "Duke API upstream request failed");
    res.status(502).json({ error: "The Duke dining service is unavailable." });
  }
});

export default router;