export type CampaignTemplate = { id: string; label: string; title: string; subject: string; preheader: string; body: string; buttonText: string };

/** Modelli pronti da cui partire: si modificano liberamente. */
export const TEMPLATES: CampaignTemplate[] = [
  {
    id: "vuota",
    label: "Mail vuota",
    title: "Nuova mail",
    subject: "",
    preheader: "",
    body: "Ciao {{nome}},\n\n",
    buttonText: "",
  },
  {
    id: "natale",
    label: "Natale",
    title: "Auguri di Natale",
    subject: "{{nome}}, i regali di Natale ti aspettano da 12 District 🎄",
    preheader: "Idee regalo, nuovi arrivi e orari speciali delle feste",
    body: "Ciao {{nome}},\n\nil Natale è alle porte e in negozio abbiamo preparato tante **idee regalo**: felpe, giacche e accessori per tutti i gusti.\n\nTi aspettiamo per scegliere insieme il regalo perfetto: lo incartiamo noi, gratis.\n\nOrari delle feste:\nlunedì–sabato 9:30–20:00\ndomenica 24 dicembre 9:30–18:00\n\nBuone feste da tutto lo staff di 12 District!",
    buttonText: "Scopri le novità",
  },
  {
    id: "saldi",
    label: "Saldi",
    title: "Saldi invernali",
    subject: "Iniziano i saldi da 12 District: fino al -50%",
    preheader: "Solo per pochi giorni, finché ci sono le taglie",
    body: "Ciao {{nome}},\n\nda sabato partono i **saldi**: sconti fino al 50% su una selezione di capi della collezione.\n\nLe taglie vanno via in fretta: passa presto a trovarci!\n\nA presto,\n12 District",
    buttonText: "Vedi i capi in saldo",
  },
  {
    id: "nuovi-arrivi",
    label: "Nuovi arrivi",
    title: "Nuovi arrivi",
    subject: "{{nome}}, è arrivata la nuova collezione",
    preheader: "Vieni a provarla in negozio",
    body: "Ciao {{nome}},\n\nè appena arrivata la **nuova collezione**: nuovi colori, nuovi modelli e i brand che ami.\n\nVieni a provarla in negozio, ti aspettiamo!\n\n12 District",
    buttonText: "Guarda la collezione",
  },
  {
    id: "black-friday",
    label: "Black Friday",
    title: "Black Friday",
    subject: "Black Friday da 12 District: sconti per un weekend",
    preheader: "Venerdì, sabato e domenica",
    body: "Ciao {{nome}},\n\nper il **Black Friday** ti aspettano sconti speciali in negozio, da venerdì a domenica.\n\nNon perdere l'occasione!\n\n12 District",
    buttonText: "Scopri le offerte",
  },
];
