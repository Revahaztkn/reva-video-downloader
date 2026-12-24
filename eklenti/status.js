function progressText(result) {
  if (result.stage === "processing") {
    return "MP4 hazırlanıyor" + (Number.isFinite(result.percent) ? " · %" + result.percent : "…");
  }
  if (!Number.isFinite(result.percent)) return "İndiriliyor…";
  const eta = Number.isFinite(result.eta) && result.eta > 0 ? " · " + result.eta + " sn kaldı" : "";
  return "İndiriliyor · %" + Math.round(result.percent) + eta;
}

function downloadMessage(result) {
  if (result.error) return result.error;
  if (result.historyError) return "Kaydedildi. Geçmişe eklenemedi.";
  if (result.legacy) return "Kaydedildi. Sürüm 2 geçmişi için Kur.cmd dosyasını çalıştır.";
  return "İndirilenler klasörüne kaydedildi.";
}
