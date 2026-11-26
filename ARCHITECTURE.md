# معماری نرخاد

Browser -> Python HTTP API -> upstream JSON provider
                           -> SQLite snapshot store
                           -> administrator session

Upstream current snapshot: latest-toman.json (30-minute publisher cadence)
Upstream symbol registry: symbols.json
Daily OHLC: history/{SYMBOL}.json

Local and online deployment use the same source tree. Local persistence is in `data/`.
For online production, mount a persistent volume at `/app/data`.
Administrator authentication is single-account and environment-configured.
