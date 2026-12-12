// LINE Developers で作った LIFF アプリの ID（例: "1234567890-AbCdEfGh"）。
// 空のままなら、ふつうのWebページとして動く（家族への共有は LINE の共有画面を開く方式）。
// 設定のしかたは SETUP.md を参照。
const LIFF_ID = "2013142180-I2m6Iyky";

// 記録を保存するサーバー（Cloudflare Workers）のURL。末尾に「/」は付けない。
// 空のままなら、記録は端末の中にだけ保存する。
const API_URL = "https://atama-no-asagohan-api.asagohan.workers.dev";
