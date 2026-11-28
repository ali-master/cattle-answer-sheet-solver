import { isIP } from "node:net";
import { networkInterfaces } from "node:os";
import { name, version } from "../package.json";

export function logStartup(
  server: { hostname: string; port: number },
  extractPath: string,
) {
  const { hostname, port } = server;
  const wildcard = hostname === "0.0.0.0" || hostname === "::";
  const url = (host: string) =>
    `http://${host.includes(":") ? "[" + host + "]" : host}:${port}`;
  const dashboard = url(wildcard ? "localhost" : hostname);
  const rows = [
    ["Listening", url(hostname)],
    ["Dashboard", dashboard + "/"],
    ["API", "POST " + dashboard + extractPath],
  ];
  if (wildcard) {
    const addresses = Object.values(networkInterfaces())
      .flat()
      .filter((iface) => iface?.family === "IPv4" && !iface.internal);
    for (const addr of new Set(addresses.map((iface) => iface!.address)))
      rows.push(["Interface", url(addr)]);
  }
  const heading = `${name}  v${version}  ·  Bun ${Bun.version}`;
  const color = process.stdout.isTTY && Bun.env.NO_COLOR === undefined;
  console.info(
    [
      color ? "\x1b[1;36m" + heading + "\x1b[0m" : heading,
      ...rows.map(([label, value]) => `  ${label.padEnd(10)} ${value}`),
    ].join("\n"),
  );
}

export function createRequestLogger(proxySetting = "") {
  const trusted = new Set(
    proxySetting
      .split(",")
      .map((ip) => ip.trim())
      .filter(Boolean),
  );
  for (const ip of trusted) {
    if (!isIP(ip))
      throw Error(
        "TRUSTED_PROXY_IPS must contain comma-separated IP addresses",
      );
  }
  return (
    method: string,
    route: string,
    peer: string | undefined,
    headers: Headers,
  ) => {
    const forwarded =
      peer && trusted.has(peer) ? headers.get("x-real-ip") : null;
    const ip = forwarded && isIP(forwarded) ? forwarded : (peer ?? "unknown");
    const started = performance.now();
    const fields = { id: crypto.randomUUID(), method, route, ip };
    console.info(
      JSON.stringify({
        time: new Date().toISOString(),
        event: "request.start",
        ...fields,
      }),
    );
    return (status: number) =>
      console.info(
        JSON.stringify({
          time: new Date().toISOString(),
          event: "request.end",
          ...fields,
          status,
          durationMs: Math.round(performance.now() - started),
        }),
      );
  };
}
