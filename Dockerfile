FROM node:24-alpine AS compiler
WORKDIR /opt/luma
COPY . .
RUN node build.cjs

FROM node:24-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
WORKDIR /opt/luma
COPY --from=compiler /opt/luma/build ./build
COPY --from=compiler /opt/luma/server.cjs ./
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.cjs"]
