// Tanggung jawab: manggil endpoint /api/external/summary di server subcont
// (lewat HTTP, via Caddy) dengan timeout pendek — karena ini public IP,
// bukan jaringan private yang stabil, jangan sampai 1 subcont yang lemot/
// down bikin Master ikut nge-hang.

const axios = require("axios");

const TIMEOUT_MS = 5000; // pendek sengaja — subcont lemot lebih baik cepat dianggap gagal

// Inti pemanggilan HTTP — dipakai bareng fetchSourceSummary & fetchSourceTrend,
// bedanya cuma path & query string yang di-hit.
async function callExternal(sourceKey, source, path) {
  if (!source.active) {
    return {
      source: sourceKey,
      label: source.label,
      status: "inactive",
      message: "Kredensial/URL belum dikonfigurasi",
      data: null,
    };
  }

  try {
    const res = await axios.get(`${source.baseUrl}${path}`, {
      headers: { "x-api-key": source.apiKey },
      timeout: TIMEOUT_MS,
      validateStatus: () => true, // kita tangani status code manual di bawah
    });

    if (res.status === 403) {
      return {
        source: sourceKey,
        label: source.label,
        status: "unauthorized",
        message: "API key ditolak subcont — cek EXTERNAL_API_KEY",
        data: null,
      };
    }

    if (res.status !== 200 || !res.data) {
      return {
        source: sourceKey,
        label: source.label,
        status: "error",
        message: `HTTP ${res.status} dari subcont`,
        data: null,
      };
    }

    // Body-nya sendiri bisa berisi status:"error" (misal DB subcont down) —
    // itu tetap HTTP 200, jadi diteruskan apa adanya ke pemanggil.
    return {
      source: sourceKey,
      label: source.label,
      status: res.data.status || "ok",
      message: res.data.message || null,
      data: res.data.data || null,
      remote_timestamp: res.data.timestamp || null,
    };
  } catch (err) {
    const timedOut = err.code === "ECONNABORTED";
    return {
      source: sourceKey,
      label: source.label,
      status: timedOut ? "timeout" : "unreachable",
      message: timedOut ? `Timeout > ${TIMEOUT_MS}ms` : err.code || err.message,
      data: null,
    };
  }
}

// Selalu resolve (gak pernah throw) — pemanggil (master.js) cukup cek field
// "status" di hasilnya, gak perlu try/catch per source.
function fetchSourceSummary(sourceKey, source, date) {
  const path = date ? `/summary?date=${date}` : "/summary";
  return callExternal(sourceKey, source, path);
}

function fetchSourceTrend(sourceKey, source, year, month) {
  return callExternal(
    sourceKey,
    source,
    `/monthly-trend?year=${year}&month=${month}`,
  );
}

function fetchSourceMonthlySummary(sourceKey, source, year, month) {
  return callExternal(
    sourceKey,
    source,
    `/monthly-summary?year=${year}&month=${month}`,
  );
}

// Buat halaman "Breakdown Tren" — start/end format YYYY-MM-DD.
function fetchSourceRangeTrend(sourceKey, source, start, end) {
  return callExternal(
    sourceKey,
    source,
    `/range-trend?start=${start}&end=${end}`,
  );
}

module.exports = {
  fetchSourceSummary,
  fetchSourceTrend,
  fetchSourceMonthlySummary,
  fetchSourceRangeTrend,
};