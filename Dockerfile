FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile
COPY build.ts tsconfig.json ./
COPY web ./web
COPY src ./src
RUN bun run build && bun build src/index.ts --target=bun --external @myriaddreamin/typst-ts-node-compiler --minify --outfile=server.js

FROM oven/bun:1.4.5-distroless@sha256:3a210956422ad81cf7532e1fc1f2eb9275d6ef4c2337a9d25d530f798e80726a
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/build ./build
COPY --from=build /app/server.js ./server/index.js
COPY --from=build /app/src/fonts ./server/fonts
COPY --from=build /app/node_modules/@myriaddreamin ./node_modules/@myriaddreamin
COPY --from=build /usr/lib/*-linux-gnu/libgcc_s.so.1 /usr/lib/
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/bun", "/app/server/index.js"]
