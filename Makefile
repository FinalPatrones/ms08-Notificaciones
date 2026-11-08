# Calidad de ms08 en local. Lo mismo corre en GitHub Actions en los PR hacia main
# (.github/workflows/calidad.yml). Requiere Node 24 / npm 11.
#   make calidad       tsc + oxlint + ESLint + Prettier + pruebas (cobertura >= 80 %) + e2e + build
#   make integracion   levanta ms08 en modo simulado y corre la colección Postman
# Con MONGO_URL_PRUEBAS (p. ej. mongodb://localhost:27017) las pruebas también cubren
# el almacén de MongoDB (db03); sin ella esas tres pruebas se saltan.

PUERTO ?= 3108

.PHONY: dependencias calidad typecheck lint formato pruebas e2e build integracion

dependencias:
	npm ci

calidad: typecheck lint formato pruebas e2e build

typecheck:
	npm run typecheck

lint:
	npm run lint

formato:
	npm run format:check

pruebas:
	npm run test:cov

e2e:
	npm run test:e2e

build:
	npm run build

integracion: build
	@NOTIFICACIONES_MODO=simulado ENVIOS_PRUEBA_HABILITADOS=true PORT=$(PUERTO) node dist/main.js > /dev/null 2>&1 & \
	pid=$$!; trap 'kill $$pid' EXIT; \
	for i in $$(seq 1 30); do curl -fsS http://localhost:$(PUERTO)/salud > /dev/null 2>&1 && break; sleep 0.5; done; \
	npx -y newman run postman/ms08-notificaciones.postman_collection.json -e postman/local.postman_environment.json \
		--env-var baseUrl=http://localhost:$(PUERTO)
