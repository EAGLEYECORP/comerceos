#!/usr/bin/env bash
# Oversell check: N buyers race for the last unit through storefront.place_order in
# parallel connections. Exactly one may win. Run after run.sh (uses the test database).
# Usage: DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres bash supabase/tests/concurrency.sh
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL}"
URL="${DATABASE_URL%/*}/${TEST_DB:-commerceos_test}"
N="${N:-20}"
q() { psql "$URL" -qtAX -v ON_ERROR_STOP=1 "$@"; }

q <<'SQL' > /dev/null
delete from auth.users where id = '99000000-0000-0000-0000-000000000001';
delete from workspaces where slug = 'race-shop';
insert into auth.users(id,email) values ('99000000-0000-0000-0000-000000000001','race@shop.test');
SQL
SITE=$(q -c "set role authenticated; set request.jwt.claim.sub = '99000000-0000-0000-0000-000000000001';
  select create_site((create_workspace('Race', 'race-shop')).id, 'Race', 'race-shop-$RANDOM', '{}', '[{\"kind\":\"home\",\"title\":\"Home\",\"path\":\"/\"}]');" | tail -1)
WS=$(q -c "select workspace_id from sites where id = '$SITE'")
q -c "set role authenticated; set request.jwt.claim.sub = '99000000-0000-0000-0000-000000000001';
  select publish_site('$WS', '$SITE');
  select save_product('$WS', '{\"title\":\"Last one\",\"handle\":\"last\",\"status\":\"active\",\"variants\":[{\"price\":900,\"on_hand\":1}]}');
  insert into payment_settings (workspace_id, manual_methods) values ('$WS', '[{\"id\":\"bank\",\"label\":\"Bank\"}]');" > /dev/null
VARIANT=$(q -c "select v.id from product_variants v where v.workspace_id = '$WS'")

CARTS=()
for i in $(seq 1 "$N"); do
  CARTS+=("$(q -c "set role anon; select storefront.cart_update('$SITE', null, '{\"add\":{\"variant_id\":\"$VARIANT\"}}') ->> 'id'" | tail -1)")
done
OUT=$(mktemp -d)
for i in "${!CARTS[@]}"; do
  ( q -c "set role anon; select storefront.place_order('$SITE', '${CARTS[$i]}', '{\"email\":\"b$i@x.test\",\"name\":\"Buyer $i\",\"address\":{\"line1\":\"1\",\"city\":\"P\",\"postal_code\":\"1\",\"country\":\"FR\"},\"payment\":\"manual:bank\"}') ->> 'number'" > "$OUT/$i" 2>&1 || true ) &
done
wait
WON=$(grep -l '^#' "$OUT"/* | wc -l)
ORDERS=$(q -c "select count(*) from orders where workspace_id = '$WS' and checkout_state = 'placed'")
LEVEL=$(q -c "select on_hand || '/' || reserved from inventory_levels where variant_id = '$VARIANT'")
echo "buyers=$N winners=$WON orders=$ORDERS on_hand/reserved=$LEVEL"
q -c "delete from workspaces where id = '$WS'; delete from auth.users where id = '99000000-0000-0000-0000-000000000001';" > /dev/null
[ "$WON" = 1 ] && [ "$ORDERS" = 1 ] && [ "$LEVEL" = "1/1" ] || { echo "✗ oversold"; cat "$OUT"/* | sort | uniq -c; exit 1; }
echo "✓ exactly one buyer got the last unit"
