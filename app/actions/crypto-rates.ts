"use server";

const CMC_API_KEY = process.env.COINCAPMARKETCAP_API_KEY;

export interface CryptoRates {
  BTC: number;
  ETH: number;
  USDT: number;
  timestamp: number;
}

export async function getCryptoRates(): Promise<CryptoRates> {
  if (!CMC_API_KEY) {
    throw new Error(
      "CoinMarketCap API key is not configured. Set COINCAPMARKETCAP_API_KEY in your environment variables."
    );
  }

  const url = new URL(
    "https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest"
  );
  url.searchParams.set("symbol", "BTC,ETH,USDT");
  url.searchParams.set("convert", "USD");

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "X-CMC_PRO_API_KEY": CMC_API_KEY,
      },
      next: { revalidate: 60 },
    });
  } catch (err) {
    throw new Error(
      `Network error connecting to CoinMarketCap: ${err instanceof Error ? err.message : "Unknown error"}. Check your internet connection and try again.`
    );
  }

  if (!response.ok) {
    let errorBody = "";
    try {
      errorBody = await response.text();
    } catch {
      errorBody = "Could not read error response";
    }
    const statusMessages: Record<number, string> = {
      400: "Bad request — check symbol parameters",
      401: "Invalid API key — verify COINCAPMARKETCAP_API_KEY is correct",
      402: "Plan limit exceeded — your CoinMarketCap plan may need an upgrade",
      403: "Access forbidden — API key lacks permission for this endpoint",
      429: "Rate limit exceeded — too many requests, wait and try again",
      500: "CoinMarketCap server error — they may be experiencing issues",
    };
    throw new Error(
      `CoinMarketCap API error (${response.status}): ${statusMessages[response.status] || errorBody || "Unknown error"}`
    );
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    throw new Error("Invalid JSON response from CoinMarketCap API");
  }

  if (data.status?.error_code && data.status?.error_code !== 0) {
    throw new Error(
      `CoinMarketCap API returned error: ${data.status?.error_message || "Unknown error (code " + data.status?.error_code + ")"}`
    );
  }

  const quote = data.data;
  if (!quote) {
    throw new Error(
      "CoinMarketCap API returned empty data — no cryptocurrency quotes received"
    );
  }

  const extractPrice = (symbol: string): number => {
    const entries = quote[symbol];
    if (!entries || !Array.isArray(entries) || entries.length === 0) {
      throw new Error(
        `Rate for ${symbol} not available from CoinMarketCap — the symbol may be invalid or delisted`
      );
    }
    const price = entries[0]?.quote?.USD?.price;
    if (typeof price !== "number") {
      throw new Error(
        `USD price for ${symbol} is missing from CoinMarketCap response`
      );
    }
    return price;
  };

  return {
    BTC: extractPrice("BTC"),
    ETH: extractPrice("ETH"),
    USDT: extractPrice("USDT"),
    timestamp: Date.now(),
  };
}
