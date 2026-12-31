// The agent writes Hindi in Devanagari, because the voice reads that correctly.
// On screen it is shown the way people type it: "aaj aapne PyTorch padha".

const WORDS: Record<string, string> = {
  मैं: "main", में: "mein", है: "hai", हैं: "hain", हूँ: "hoon", हूं: "hoon", हो: "ho", था: "tha", थी: "thi", थे: "the",
  नहीं: "nahi", हाँ: "haan", हां: "haan", क्या: "kya", क्यों: "kyun", यह: "yeh", ये: "ye", वह: "woh", वो: "woh",
  और: "aur", या: "ya", तो: "toh", भी: "bhi", ही: "hi", कि: "ki", की: "ki", के: "ke", को: "ko", से: "se", पर: "par",
  एक: "ek", दो: "do", जो: "jo", वही: "wahi", यही: "yahi", यहाँ: "yahan", यहां: "yahan", वहाँ: "wahan", वहां: "wahan",
  कहाँ: "kahan", कहां: "kahan", बहुत: "bahut", पहले: "pehle", पहला: "pehla", पहली: "pehli", रहना: "rehna", कहना: "kehna",
  कहते: "kehte", रहते: "rehte", रहता: "rehta", रहती: "rehti", कहता: "kehta", कहती: "kehti", समझ: "samajh", समझना: "samajhna",
  मतलब: "matlab", इसलिए: "isliye", लिए: "liye", लिये: "liye", चाहिए: "chahiye", गया: "gaya", गई: "gayi", गए: "gaye",
  किया: "kiya", दिया: "diya", लिया: "liya", छह: "chhe", नौ: "nau", जैसे: "jaise", कैसे: "kaise", ऐसे: "aise", वैसे: "waise",
  आप: "aap", हम: "hum", तुम: "tum", दिन: "din", बजे: "baje", ज़्यादा: "zyada", ज्यादा: "zyada", सिर्फ: "sirf", सिर्फ़: "sirf",
};

// English words that the model still writes in Devanagari now and then. The
// voice says them better, and they read better, in Latin letters.
const ENGLISH: Record<string, string> = {
  नोट: "note", नोट्स: "notes", स्टेप: "step", स्टेप्स: "steps", अपडेट: "update", अपडेट्स: "updates", रीसेट: "reset",
  मॉडल: "model", मॉडल्स: "models", डेटा: "data", डाटा: "data", फ़ाइल: "file", फाइल: "file", पेज: "page", स्लाइड: "slide",
  टॉपिक: "topic", टॉपिक्स: "topics", चैप्टर: "chapter", कोड: "code", फ़ंक्शन: "function", फंक्शन: "function", लॉस: "loss",
  ग्रेडिएंट: "gradient", ग्रेडिएंट्स: "gradients", टेंसर: "tensor", टेन्सर: "tensor", टेंसर्स: "tensors", लेयर: "layer",
  ट्रेनिंग: "training", लर्निंग: "learning", मशीन: "machine", नेटवर्क: "network", न्यूरल: "neural", पैरामीटर: "parameter",
  पैरामीटर्स: "parameters", इनपुट: "input", आउटपुट: "output", बैकप्रोपेगेशन: "backpropagation", पायटॉर्च: "PyTorch",
  पाइटॉर्च: "PyTorch", पायथन: "Python", पाइथन: "Python", एग्ज़ाम: "exam", एग्जाम: "exam", इंटरव्यू: "interview",
  प्रोजेक्ट: "project", टेस्ट: "test", क्विज़: "quiz", लिंक: "link", फॉर्मूला: "formula", फ़ॉर्मूला: "formula",
  वैल्यू: "value", एरर: "error", लूप: "loop", पीडीएफ: "PDF", एआई: "AI", ऑप्टिमाइज़र: "optimizer", बेसिक्स: "basics",
  ऑपरेशन: "operation", ग्राफ़: "graph", ग्राफ: "graph", नोड: "node", रिकॉर्ड: "record", कॉल: "call", सेट: "set",
  क्लास: "class", चेन: "chain", रूल: "rule", डेरिवेटिव: "derivative", डेरिवेटिव्स: "derivatives", चेनरूल: "chain rule", रिवाइज़: "revise", समरी: "summary", एग्ज़ाम्पल: "example",
  ज़ूम: "zoom", वेव: "wave", वेव्स: "waves", लाइट: "light", लैंप: "lamp", लैम्प: "lamp", एंटीना: "antenna", एटम: "atom", एटम्स: "atoms", फोटॉन: "photon",
  फ़ोटॉन: "photon", इलेक्ट्रॉन: "electron", इलेक्ट्रॉन्स: "electrons", एनर्जी: "energy", सिग्नल: "signal", सोर्स: "source", रेडियो: "radio",
};
const HINDI = /[\u0900-\u0963\u0970-\u097f]+/g;
export const fixEnglish = (text: string) =>
  text.normalize("NFC").replace(HINDI, (word) => ENGLISH[word] ?? word);

const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh",
  ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n", प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l",
  व: "v", श: "sh", ष: "sh", स: "s", ह: "h", ळ: "l",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f", "य़": "y",
};
const VOWELS: Record<string, string> = {
  अ: "a", आ: "aa", इ: "i", ई: "ee", उ: "u", ऊ: "oo", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e",
};
const SIGNS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};
const HALANT = "्";
const NUKTA = "़";

type Sound = { consonant: string; vowel: string; silent?: boolean; nasal?: boolean };

function word(text: string) {
  // One spelling for letters that can be stored in two ways.
  const letters = text.normalize("NFC").replace(/[\u0958-\u095f]/g, (letter) => letter.normalize("NFD"));
  const known = WORDS[text] ?? WORDS[letters];
  if (known) return known;

  const sounds: Sound[] = [];
  for (let i = 0; i < letters.length; i++) {
    let letter = letters[i];
    if (letters[i + 1] === NUKTA) letter += letters[++i];
    const last = sounds.at(-1);
    const consonant = CONSONANTS[letter] ?? CONSONANTS[letter[0]];
    if (consonant) sounds.push({ consonant, vowel: "a" });
    else if (VOWELS[letter]) sounds.push({ consonant: "", vowel: VOWELS[letter] });
    else if (!last) continue;
    else if (SIGNS[letter]) last.vowel = SIGNS[letter];
    else if (letter === HALANT) Object.assign(last, { vowel: "", silent: true });
    else if (letter === "ं" || letter === "ँ") last.nasal = true;
    else if (letter === "ः") last.vowel += "h";
  }

  // An "a" that is written nowhere is not spoken at the end of a word, nor
  // between two vowels: padhaना is "padhna".
  const inherent = (sound?: Sound) => !!sound?.consonant && sound.vowel === "a" && !sound.nasal;
  const end = sounds.length - 1;
  if (end > 0 && inherent(sounds[end])) sounds[end].vowel = "";
  for (let i = end - 1; i > 0; i--) {
    if (inherent(sounds[i]) && sounds[i + 1].vowel && sounds[i + 1].consonant && sounds[i - 1].vowel) sounds[i].vowel = "";
  }

  return sounds
    .map(({ consonant, vowel, nasal }, i) => {
      // Long vowels are mostly typed short after the first syllable: "padha", "bani".
      if (i === end && !nasal && consonant) vowel = { aa: "a", ee: "i", oo: "u" }[vowel] ?? vowel;
      if (i > 0 && vowel === "aa") vowel = "a";
      if (i > 0 && !consonant) vowel = { ee: "i", e: sounds[i - 1].vowel === "i" ? "ye" : "e" }[vowel] ?? vowel;
      if (consonant === "v" && vowel.startsWith("a") && i > 0) consonant = "w";
      const next = sounds[i + 1]?.consonant ?? "";
      return consonant + vowel + (nasal ? (/^[pbm]/.test(next) ? "m" : "n") : "");
    })
    .join("")
    .replace("chchh", "chh");
}

/** Hindi in Latin letters. Everything else stays as it is. */
export const toHinglish = (text: string) =>
  fixEnglish(text)
    .replace(HINDI, word)
    .replace(/[\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - 0x966))
    .replace(/\s*[।॥]/g, ".")
    // A sentence starts with a capital.
    .replace(/(^|[.!?]\s+)([a-z])/g, (_, before: string, first: string) => before + first.toUpperCase());
