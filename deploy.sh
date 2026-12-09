#!/usr/bin/env bash
set -e

echo "=================================================="
echo "🚀 [DEPLOY] Iniciando processo de atualização..."
echo "=================================================="

# Detect docker command (docker compose or docker-compose)
DOCKER_COMPOSE="docker compose"
if ! docker compose version &>/dev/null; then
  if command -v docker-compose &>/dev/null; then
    DOCKER_COMPOSE="docker-compose"
  fi
fi

# Ensure .env exists in current working dir for Docker
if [ ! -f .env ]; then
  for env_path in \
    ~/Desenvolvimento/central-associacao/.env \
    /home/pablosantos/Desenvolvimento/central-associacao/.env \
    /home/mateus/Desenvolvimento/central-associacao/.env \
    ~/.env \
    ../.env
  do
    if [ -f "$env_path" ]; then
      cp "$env_path" .env
      break
    fi
  done

  if [ ! -f .env ] && [ -f .env.example ]; then
    cp .env.example .env
  fi
fi

# 1. Baixar as últimas alterações do repositório (se aplicável)
echo "📦 1/5 Verificando código atualizado..."
git pull origin main 2>/dev/null || true

# 2. Verificar espaço em disco e limpar cache/imagens Docker antigas antes do build
echo "🧹 Limpando imagens/cache Docker antigos antes do build..."
DISK_INFO=$( (df -Pk /var/lib/containerd 2>/dev/null || df -Pk /) | awk 'NR==2 {print $4, $5}' )
DISK_AVAIL_KB=$(echo "$DISK_INFO" | awk '{print $1}')
DISK_USAGE=$(echo "$DISK_INFO" | awk '{gsub("%",""); print $2}')
echo "💾 Disco antes da limpeza: ${DISK_USAGE:-?}% usado ($(( ${DISK_AVAIL_KB:-0} / 1024 )) MB livres)"

docker image prune -f || true
if [ -z "$DISK_USAGE" ] || [ "$DISK_USAGE" -ge 75 ] || [ "${DISK_AVAIL_KB:-0}" -lt 5242880 ]; then
  echo "⚠️ Pouco espaço em disco — executando limpeza completa de build cache e imagens não utilizadas..."
  docker builder prune -af || true
  docker image prune -af || true
  df -h / || true
else
  docker builder prune -f --filter "until=168h" || true
fi

# 2. Reconstruir e subir os containers Docker
echo "🐳 2/5 Reconstruindo e iniciando containers Docker..."
$DOCKER_COMPOSE up -d --build --remove-orphans

# Aguardar o banco de dados estar 100% pronto para aceitar conexões
echo "⏳ Aguardando PostgreSQL inicializar..."
until $DOCKER_COMPOSE exec -T postgres pg_isready -U ${POSTGRES_USER:-postgres} &>/dev/null; do
  sleep 1
done
echo "✅ PostgreSQL pronto para conexões!"

# 3. Criar backup (dump) de segurança do banco de dados antes da atualização
echo "💾 3/5 Gerando dump de segurança do banco de dados..."
mkdir -p backups
DUMP_FILENAME="backups/dump_central_associacao_$(date +%Y%m%d_%H%M%S).sql"
if $DOCKER_COMPOSE exec -T postgres pg_dump -U ${POSTGRES_USER:-postgres} ${POSTGRES_DB:-central_associacao} > "$DUMP_FILENAME" 2>/dev/null; then
  echo "✅ Backup salvo com sucesso em: $DUMP_FILENAME"
  # Guardar cópia em dump_central_associacao.sql principal
  cp "$DUMP_FILENAME" dump_central_associacao.sql 2>/dev/null || true
else
  echo "⚠️ Aviso: Não foi possível gerar dump automático do PostgreSQL, continuando..."
fi

# 4. Sincronizar esquema do banco de dados PostgreSQL e rodar seed do Admin
echo "🗄️  4/5 Sincronizando banco de dados e garantindo admin..."
$DOCKER_COMPOSE exec -T postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'email'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'users'
      AND column_name = 'username'
  ) THEN
    ALTER TABLE "users" RENAME COLUMN "email" TO "username";

    UPDATE "users" u
    SET "username" = LOWER(TRIM(SPLIT_PART(u."username", '@', 1)))
    WHERE u."username" LIKE '%@%'
      AND NULLIF(LOWER(TRIM(SPLIT_PART(u."username", '@', 1))), '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM "users" u2
        WHERE u2."id" <> u."id"
          AND LOWER(TRIM(SPLIT_PART(u2."username", '@', 1))) = LOWER(TRIM(SPLIT_PART(u."username", '@', 1)))
      );

    IF EXISTS (
      SELECT 1
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'users'
        AND indexname = 'users_email_key'
    ) THEN
      ALTER INDEX "users_email_key" RENAME TO "users_username_key";
    END IF;
  END IF;
END $$;
SQL
$DOCKER_COMPOSE exec -T backend sh -c 'PATH="/app/node_modules/.bin:$PATH" ./node_modules/.bin/prisma db push'
$DOCKER_COMPOSE exec -T backend sh -c 'PATH="/app/node_modules/.bin:$PATH" ./node_modules/.bin/prisma db seed'

# 5. Limpar imagens e cache Docker antigos para economizar disco
echo "🧹 5/5 Limpando imagens e cache docker antigos..."
docker image prune -f || true
docker builder prune -f --filter "until=168h" || true

# Ensure workspace permissions remain accessible to runner user
chown -R $USER:$USER . 2>/dev/null || true

echo "=================================================="
echo "✅ [DEPLOY OK] Aplicação atualizada com sucesso!"
echo "=================================================="
