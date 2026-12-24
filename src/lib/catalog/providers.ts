import schemaJson from "../../../schema/baserow-schema.json";

/**
 * Built-in provider catalog (focus on Germany/EU). Used for:
 *  - import: domain → provider + category
 *  - provider dialog: suggestions with website/login URL
 * Category names are the German names of the default categories in schema/baserow-schema.json;
 * matchCategory() also finds their English counterparts.
 */
export type CatalogEntry = { name: string; domains: string[]; website: string; loginUrl?: string; category: string };

const e = (name: string, domains: string[], category: string, loginUrl?: string): CatalogEntry => ({
  name, domains, category, website: `https://${domains[0]}`, loginUrl,
});

export const PROVIDER_CATALOG: CatalogEntry[] = [
  // E-Mail
  e("Google / Gmail", ["google.com", "gmail.com", "accounts.google.com", "google.de"], "E-Mail", "https://accounts.google.com"),
  e("GMX", ["gmx.net", "gmx.de"], "E-Mail", "https://www.gmx.net"),
  e("WEB.DE", ["web.de"], "E-Mail", "https://web.de"),
  e("T-Online Mail", ["t-online.de"], "E-Mail", "https://email.t-online.de"),
  e("Outlook / Microsoft", ["microsoft.com", "live.com", "outlook.com", "hotmail.com", "microsoftonline.com", "office.com"], "E-Mail", "https://login.live.com"),
  e("Apple-ID / iCloud", ["apple.com", "icloud.com"], "E-Mail", "https://account.apple.com"),
  e("Yahoo", ["yahoo.com", "yahoo.de"], "E-Mail"),
  e("Proton", ["proton.me", "protonmail.com"], "E-Mail", "https://account.proton.me"),
  e("Posteo", ["posteo.de"], "E-Mail"),
  e("mailbox.org", ["mailbox.org"], "E-Mail"),
  e("freenet Mail", ["freenet.de"], "E-Mail"),
  // Shopping
  e("Amazon", ["amazon.de", "amazon.com", "amazon.co.uk"], "Shopping", "https://www.amazon.de/ap/signin"),
  e("eBay", ["ebay.de", "ebay.com"], "Shopping", "https://signin.ebay.de"),
  e("Kleinanzeigen", ["kleinanzeigen.de", "ebay-kleinanzeigen.de"], "Shopping"),
  e("Otto", ["otto.de"], "Shopping"),
  e("Zalando", ["zalando.de"], "Shopping"),
  e("IKEA", ["ikea.com", "ikea.de"], "Shopping"),
  e("MediaMarkt", ["mediamarkt.de"], "Shopping"),
  e("Saturn", ["saturn.de"], "Shopping"),
  e("Lidl", ["lidl.de"], "Shopping"),
  e("Aldi", ["aldi-sued.de", "aldi-nord.de"], "Shopping"),
  e("REWE", ["rewe.de"], "Shopping"),
  e("dm", ["dm.de"], "Shopping"),
  e("Rossmann", ["rossmann.de"], "Shopping"),
  e("Payback", ["payback.de"], "Shopping"),
  e("Temu", ["temu.com"], "Shopping"),
  e("AliExpress", ["aliexpress.com"], "Shopping"),
  e("Thomann", ["thomann.de"], "Shopping"),
  e("Conrad", ["conrad.de"], "Shopping"),
  e("Alternate", ["alternate.de"], "Shopping"),
  e("Mindfactory", ["mindfactory.de"], "Shopping"),
  e("Tchibo", ["tchibo.de"], "Shopping"),
  e("Douglas", ["douglas.de"], "Shopping"),
  e("Booking.com", ["booking.com"], "Shopping"),
  e("Airbnb", ["airbnb.de", "airbnb.com"], "Shopping"),
  e("Lieferando", ["lieferando.de"], "Shopping"),
  e("Deutsche Bahn", ["bahn.de", "int.bahn.de"], "Sonstiges", "https://www.bahn.de"),
  e("DHL", ["dhl.de"], "Sonstiges", "https://www.dhl.de"),
  e("Hermes", ["myhermes.de", "hermesworld.com"], "Sonstiges"),
  e("DPD", ["dpd.de", "dpd.com"], "Sonstiges"),
  e("Deutsche Post", ["deutschepost.de"], "Sonstiges"),
  e("ADAC", ["adac.de"], "Versicherungen"),
  // Streaming / Medien
  e("Netflix", ["netflix.com"], "Streaming", "https://www.netflix.com/login"),
  e("Disney+", ["disneyplus.com"], "Streaming"),
  e("Amazon Prime Video", ["primevideo.com"], "Streaming"),
  e("Spotify", ["spotify.com"], "Streaming", "https://accounts.spotify.com/login"),
  e("YouTube", ["youtube.com"], "Streaming"),
  e("Apple TV / Music", ["tv.apple.com", "music.apple.com"], "Streaming"),
  e("DAZN", ["dazn.com"], "Streaming"),
  e("WOW (Sky)", ["wowtv.de"], "Streaming"),
  e("Sky", ["sky.de"], "Streaming"),
  e("RTL+", ["plus.rtl.de", "rtl.de"], "Streaming"),
  e("Joyn", ["joyn.de"], "Streaming"),
  e("Paramount+", ["paramountplus.com"], "Streaming"),
  e("Audible", ["audible.de", "audible.com"], "Streaming"),
  e("Deezer", ["deezer.com"], "Streaming"),
  e("Waipu.tv", ["waipu.tv"], "Streaming"),
  e("Zattoo", ["zattoo.com"], "Streaming"),
  e("Rundfunkbeitrag", ["rundfunkbeitrag.de"], "Behörden"),
  // Banken / Finanzen
  e("Sparkasse", ["sparkasse.de"], "Banken"),
  e("Volksbank / Raiffeisenbank", ["vr.de", "volksbank.de"], "Banken"),
  e("ING", ["ing.de"], "Banken", "https://banking.ing.de"),
  e("DKB", ["dkb.de"], "Banken", "https://banking.dkb.de"),
  e("Commerzbank", ["commerzbank.de"], "Banken"),
  e("comdirect", ["comdirect.de"], "Banken"),
  e("Deutsche Bank", ["deutsche-bank.de"], "Banken"),
  e("Postbank", ["postbank.de"], "Banken"),
  e("N26", ["n26.com"], "Banken", "https://app.n26.com"),
  e("C24 Bank", ["c24.de"], "Banken"),
  e("Consorsbank", ["consorsbank.de"], "Banken"),
  e("Trade Republic", ["traderepublic.com"], "Banken"),
  e("Scalable Capital", ["scalable.capital"], "Banken"),
  e("Santander", ["santander.de"], "Banken"),
  e("Targobank", ["targobank.de"], "Banken"),
  e("Barclays", ["barclays.de"], "Banken"),
  e("Advanzia", ["advanzia.com"], "Banken"),
  e("PayPal", ["paypal.com", "paypal.de"], "Banken", "https://www.paypal.com/signin"),
  e("Klarna", ["klarna.com"], "Banken"),
  e("Schufa", ["meineschufa.de", "schufa.de"], "Banken"),
  e("Check24", ["check24.de"], "Sonstiges"),
  e("Verivox", ["verivox.de"], "Sonstiges"),
  // Versicherungen / Gesundheit
  e("AOK", ["aok.de"], "Versicherungen"),
  e("Techniker Krankenkasse", ["tk.de"], "Versicherungen"),
  e("Barmer", ["barmer.de"], "Versicherungen"),
  e("DAK-Gesundheit", ["dak.de"], "Versicherungen"),
  e("IKK", ["ikk-classic.de"], "Versicherungen"),
  e("BKK", ["bkk.de"], "Versicherungen"),
  e("HUK-COBURG", ["huk.de", "huk24.de"], "Versicherungen"),
  e("Allianz", ["allianz.de"], "Versicherungen"),
  e("ERGO", ["ergo.de"], "Versicherungen"),
  e("AXA", ["axa.de"], "Versicherungen"),
  e("Generali", ["generali.de"], "Versicherungen"),
  e("DEVK", ["devk.de"], "Versicherungen"),
  e("R+V", ["ruv.de"], "Versicherungen"),
  e("SV SparkassenVersicherung", ["sparkassenversicherung.de"], "Versicherungen"),
  e("WGV", ["wgv.de"], "Versicherungen"),
  e("Signal Iduna", ["signal-iduna.de"], "Versicherungen"),
  e("Debeka", ["debeka.de"], "Versicherungen"),
  e("Doctolib", ["doctolib.de"], "Sonstiges"),
  // Behörden
  e("ELSTER", ["elster.de"], "Behörden", "https://www.elster.de/eportal/login"),
  e("Deutsche Rentenversicherung", ["deutsche-rentenversicherung.de"], "Behörden"),
  e("Bundesagentur für Arbeit", ["arbeitsagentur.de"], "Behörden"),
  e("BundID", ["id.bund.de"], "Behörden"),
  e("Familienkasse", ["familienkasse.de"], "Behörden"),
  e("Kraftfahrt-Bundesamt", ["kba.de"], "Behörden"),
  e("service-bw", ["service-bw.de"], "Behörden"),
  // Mobilfunk / Internet / Energie
  e("Telekom", ["telekom.de"], "Mobilfunk", "https://www.telekom.de/kundencenter"),
  e("Vodafone", ["vodafone.de"], "Mobilfunk", "https://www.vodafone.de/meinvodafone"),
  e("O2 / Telefónica", ["o2online.de"], "Mobilfunk"),
  e("1&1", ["1und1.de", "1and1.de"], "Internet"),
  e("congstar", ["congstar.de"], "Mobilfunk"),
  e("Aldi Talk", ["alditalk.de", "alditalk-kundenportal.de"], "Mobilfunk"),
  e("fraenk", ["fraenk.de"], "Mobilfunk"),
  e("Lidl Connect", ["lidl-connect.de"], "Mobilfunk"),
  e("PYUR", ["pyur.com"], "Internet"),
  e("NetCom BW", ["netcom-bw.de"], "Internet"),
  e("EnBW", ["enbw.com"], "Internet"),
  e("E.ON", ["eon.de"], "Internet"),
  e("Stadtwerke", ["stadtwerke.de"], "Internet"),
  e("IONOS", ["ionos.de", "ionos.com"], "Internet", "https://login.ionos.de"),
  e("Strato", ["strato.de"], "Internet"),
  e("Cloudflare", ["cloudflare.com"], "Internet", "https://dash.cloudflare.com/login"),
  e("Fritz!Box / AVM", ["avm.de", "myfritz.net"], "Internet"),
  // Smart Home
  e("Amazon Alexa", ["alexa.amazon.de"], "Smart Home"),
  e("Google Home / Nest", ["home.google.com", "nest.com"], "Smart Home"),
  e("Philips Hue", ["meethue.com", "philips-hue.com"], "Smart Home"),
  e("Ring", ["ring.com"], "Smart Home"),
  e("Bosch Smart Home", ["bosch-smarthome.com"], "Smart Home"),
  e("homematic IP", ["homematic-ip.com"], "Smart Home"),
  e("tado°", ["tado.com"], "Smart Home"),
  e("Ubiquiti / UniFi", ["ui.com", "unifi.ui.com"], "Smart Home", "https://account.ui.com"),
  e("Tapo / TP-Link", ["tp-link.com", "tapo.com"], "Smart Home"),
  e("Shelly", ["shelly.cloud"], "Smart Home"),
  e("Home Connect", ["home-connect.com"], "Smart Home"),
  // Social Media / Messenger
  e("Facebook", ["facebook.com"], "Social Media", "https://www.facebook.com/login"),
  e("Instagram", ["instagram.com"], "Social Media"),
  e("WhatsApp", ["whatsapp.com"], "Social Media"),
  e("X / Twitter", ["x.com", "twitter.com"], "Social Media"),
  e("LinkedIn", ["linkedin.com"], "Social Media"),
  e("XING", ["xing.com"], "Social Media"),
  e("TikTok", ["tiktok.com"], "Social Media"),
  e("Snapchat", ["snapchat.com"], "Social Media"),
  e("Pinterest", ["pinterest.de", "pinterest.com"], "Social Media"),
  e("Reddit", ["reddit.com"], "Social Media"),
  e("Telegram", ["telegram.org"], "Social Media"),
  e("Signal", ["signal.org"], "Social Media"),
  e("Discord", ["discord.com"], "Social Media", "https://discord.com/login"),
  e("Threema", ["threema.ch"], "Social Media"),
  e("Zoom", ["zoom.us"], "Social Media"),
  e("Skype", ["skype.com"], "Social Media"),
  // Gaming
  e("Steam", ["steampowered.com", "steamcommunity.com"], "Gaming", "https://store.steampowered.com/login"),
  e("PlayStation", ["playstation.com", "sonyentertainmentnetwork.com"], "Gaming"),
  e("Xbox", ["xbox.com"], "Gaming"),
  e("Nintendo", ["nintendo.com", "nintendo.de"], "Gaming", "https://accounts.nintendo.com"),
  e("Epic Games", ["epicgames.com"], "Gaming"),
  e("EA", ["ea.com"], "Gaming"),
  e("Ubisoft", ["ubisoft.com"], "Gaming"),
  e("Battle.net", ["battle.net", "blizzard.com"], "Gaming"),
  e("Riot Games", ["riotgames.com"], "Gaming"),
  e("GOG", ["gog.com"], "Gaming"),
  e("Twitch", ["twitch.tv"], "Gaming"),
  e("Minecraft", ["minecraft.net"], "Gaming"),
  e("Roblox", ["roblox.com"], "Gaming"),
  // Sonstiges / Cloud
  e("Dropbox", ["dropbox.com"], "Sonstiges"),
  e("GitHub", ["github.com"], "Sonstiges", "https://github.com/login"),
  e("Adobe", ["adobe.com"], "Sonstiges"),
  e("OpenAI / ChatGPT", ["openai.com", "chatgpt.com"], "Sonstiges"),
  e("Anthropic / Claude", ["claude.ai", "anthropic.com"], "Sonstiges"),
  e("Canva", ["canva.com"], "Sonstiges"),
  e("Duolingo", ["duolingo.com"], "Sonstiges"),
  e("Strava", ["strava.com"], "Sonstiges"),
  e("Garmin", ["garmin.com"], "Sonstiges"),
  e("Fitbit", ["fitbit.com"], "Sonstiges"),
  e("Samsung Account", ["samsung.com"], "Sonstiges"),
  e("Xiaomi", ["mi.com", "xiaomi.com"], "Sonstiges"),
  e("Uber", ["uber.com"], "Sonstiges"),
  e("FlixBus", ["flixbus.de"], "Sonstiges"),
  e("Lufthansa", ["lufthansa.com"], "Sonstiges"),
  e("Ryanair", ["ryanair.com"], "Sonstiges"),
  e("Eurowings", ["eurowings.com"], "Sonstiges"),
  e("Wero / paydirekt", ["wero-wallet.eu", "giropay.de"], "Banken"),
];

/** Mehrteilige Endungen, bei denen die registrierbare Domain drei Labels hat */
const MULTI_TLD = new Set(["co.uk", "com.au", "co.at", "or.at", "gv.at", "com.tr", "co.jp", "com.br"]);

/** IPs, localhost und interne Namen (.lan, .local, fritz.box …) → kein „registrierbarer“ Teil */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "").replace(/:\d+$/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(":")) return true;
  if (!h.includes(".")) return true;
  return /\.(lan|local|localdomain|home|home\.arpa|internal|intranet|box|corp|test|invalid|localhost)$/.test(h);
}

export function registrableDomain(host: string): string {
  const h = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (isPrivateHost(h)) return h;
  const parts = h.split(".");
  if (parts.length <= 2) return h;
  const last2 = parts.slice(-2).join(".");
  return MULTI_TLD.has(last2) ? parts.slice(-3).join(".") : last2;
}

const byDomain = new Map<string, CatalogEntry>();
for (const c of PROVIDER_CATALOG) for (const d of c.domains) byDomain.set(d, c);

/** Findet einen Katalogeintrag zur URL/Domain (exakter Host zuerst, dann registrierbare Domain). */
export function findCatalogByHost(host: string): CatalogEntry | undefined {
  const h = host.toLowerCase().replace(/^www\./, "");
  if (byDomain.has(h)) return byDomain.get(h);
  const reg = registrableDomain(h);
  if (byDomain.has(reg)) return byDomain.get(reg);
  // Sparkassen/Volksbanken haben regionale Domains (sparkasse-xyz.de, vb-xyz.de)
  if (/^sparkasse[-.]/.test(reg) || reg.includes("sparkasse")) return byDomain.get("sparkasse.de");
  if (/^(volksbank|vr|vb|raiba|rb)[-.]/.test(reg) || /volksbank|raiffeisen/.test(reg)) return byDomain.get("vr.de");
  return undefined;
}

export function findCatalogByName(name: string): CatalogEntry | undefined {
  const n = name.trim().toLowerCase();
  return PROVIDER_CATALOG.find((c) => c.name.toLowerCase() === n || c.name.toLowerCase().split(" / ")[0] === n);
}

/** Schöner Anbietername aus einer unbekannten Domain: "mein-shop.de" → "Mein-Shop" */
export function nameFromDomain(host: string): string {
  const label = registrableDomain(host).split(".")[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const SEED_CATEGORIES = (schemaJson as { seed: { categories: { name: string; name_en: string }[] } }).seed.categories;

/** Finds the existing category for a catalog category name – in German or English. */
export function matchCategory<T extends { name: string }>(categories: T[], catalogCategory: string): T | undefined {
  if (!catalogCategory) return undefined;
  const seed = SEED_CATEGORIES.find((c) => c.name.toLowerCase() === catalogCategory.toLowerCase());
  const names = new Set([catalogCategory, seed?.name, seed?.name_en].filter(Boolean).map((n) => n!.toLowerCase()));
  return categories.find((c) => names.has(c.name.trim().toLowerCase()));
}
