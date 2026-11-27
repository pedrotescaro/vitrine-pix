# Respostas reais do staging (Fase 0)

Cole aqui as respostas dos testes com curl, sem o token.

```bash
export JUNTOSEFAZ_TOKEN=...   # no terminal, nunca em arquivo versionado
curl -s -X POST https://www.juntosefaz.com.br/gateway/api/v1/payments \
  -H "Authorization: Bearer $JUNTOSEFAZ_TOKEN" -H "Content-Type: application/json" \
  -d '{"amount":39.9,"currency":"BRL","reference":"teste-1","method":"pix"}'

curl -s https://www.juntosefaz.com.br/gateway/api/v1/payments/<id> \
  -H "Authorization: Bearer $JUNTOSEFAZ_TOKEN"
```

## POST /payments

## GET /payments/:id

## Erro 401 (token errado)
