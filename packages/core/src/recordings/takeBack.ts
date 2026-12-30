import { evidenceTerms, sourceShare } from "../rag/citations";
import { foldDiacritics } from "../rag/text";
import { compiled } from "./compiled";
import { daysIn } from "./dates";
import { amountsOf, NUMBER_WORDS } from "./facts";
import { CJK } from "./transcript";

/** "The left, sorry, the right heel": what a speaker takes back while dictating, and how to carry it out without a model. */
interface Cues {
  /** Set off on both sides, "…, sorry, …": the same word inside a sentence is just a word. */
  word: string;
  /** Said for nothing else, so a pause before it is enough. */
  phrase: string;
  /** "I mean": takes something back, or says what a word stands for. */
  means?: string;
  /** Also the start of an ordinary sentence ("No, she never smoked."): at the start of a line only a plain swap counts. */
  weak: string;
  /** A weak word that no pause follows, "…, actually 1,850": only ever for a plain swap. */
  bare?: string;
  /** Between two amounts it needs no pause, "600 no 400 milligrams": only words that never mean "but not the other one". */
  between?: string;
  /** "Let me start again": what comes takes the place of the sentence from where it begins the same. */
  restart: string;
  /** Takes the whole last sentence back; said with "that" alone it needs a pause on both sides. */
  erase: string;
  eraseThat?: string;
  /** Said after the right words: "two weeks, it should read". */
  trail?: string;
  /** Between the cue and the right words: "sorry, I meant …", "no, the date is …". */
  lead: string;
  /** "Not Thursday but Friday" said about the sentence before. */
  contrast: string;
  /** The speaker talks about the dictation: nothing code can carry out, but somebody has to look. */
  about: string;
}

const CUES: Record<string, Cues> = {
  en: {
    word: "(?:oh,? |no,? )?sorry|(?:a )?correction|(?:no,? )?(?:wait|hang on|hold on)|rather|excuse me|(?:i )?beg your pardon|my mistake|oops|i misspoke",
    phrase: "no,? sorry|make (?:that|it)|or rather|let me (?:rephrase|correct) that|i (?:misread|misspoke|got that wrong)[^,.;]{0,30}(?=[,.;])",
    means: "i mean|i meant",
    weak: "no|actually",
    bare: "actually",
    between: "(?:no,? )?sorry|correction|i mean|i meant|make that|or rather|no",
    restart: "let me (?:start|say|do) (?:that|this|it|over)?(?: (?:bit|sentence|part|one))?,? ?(?:again|over|once more)|(?:i['’]ll |let me )?start(?:ing)? (?:again|over)",
    erase: "(?:no,? |wait,? )?(?:please )?(?:scratch|strike|delete|erase|cross out|take (?:back|out)|remove) (?:(?:that|this|the) (?:(?:last|previous|whole|entire) )+(?:sentence|paragraph|bit|part)|(?:that|this) (?:sentence|paragraph))(?: please)?",
    eraseThat: "(?:no,? )?(?:scratch|strike|delete|erase) (?:that|this)",
    trail: "(?:it|that) should (?:read|say|be)",
    lead: "that(?:['’]s| is| was| should be)|it(?:['’]s| is| was| should be)|i meant?|make (?:that|it)|should be|the (?:date|dose|name|address|amount|figure|time) (?:is|was|should be)|(?:i['’]ve|i) (?:got|had|said|read) (?:that|it|this|those) [^,.;]{0,20}(?:wrong|backwards|mixed up)[^,.;]{0,12}[,.;]",
    contrast: "not (.+?),? (?:but |it['’]s )?(.+)",
    about: "(?:the|that) (?:last|previous) sentence|what i(?:['’]ve)? just said|start (?:that|this) [\\p{L} ]{0,20}again|^correction (?:to|on|for) ",
  },
  de: {
    word: "(?:nein,? )?(?:entschuldigung|verzeihung|pardon|sorry)|korrektur|(?:ach )?quatsch|(?:oder )?vielmehr|(?:nein,? |ach,? )?(?:halt|moment(?: mal)?)|ach|ich habe mich versprochen|versprecher",
    phrase: "ich korrigiere|besser gesagt|ach quatsch|genauer gesagt|oder vielmehr",
    means: "ich meine|ich meinte",
    weak: "nein",
    bare: "ach",
    between: "(?:nein,? )?(?:entschuldigung|verzeihung|pardon|sorry)|nein|korrektur|quatsch|ich meine|ich korrigiere|vielmehr|besser gesagt",
    restart: "ich (?:setze|fange|beginne) (?:noch ?mal|nochmals|noch einmal)(?: neu| von vorne?)? ?(?:an)?|noch ?mal von vorne?",
    erase: "(?:nein,? |halt,? )?(?:bitte )?(?:den|diesen) (?:(?:letzten|vorigen|ganzen) )*satz (?:bitte )?(?:ganz |komplett |wieder )?(?:streichen|löschen|weglassen|rausnehmen)|(?:bitte )?(?:streichen|löschen) sie (?:bitte )?(?:den|diesen) (?:(?:letzten|vorigen|ganzen) )*satz|(?:bitte )?letzten satz (?:bitte )?(?:streichen|löschen)",
    eraseThat: "(?:nein,? )?(?:das (?:bitte )?(?:streichen|löschen)|(?:bitte )?streichen sie das)",
    trail: "(?:so )?(?:muss|müsste|sollte) (?:es|das) (?:heißen|lauten)",
    lead: "(?:es|das) (?:ist|war|sind|waren)|ich (?:meine|meinte)|richtig ist|(?:das datum|die dosis|der name|der betrag|die adresse) ist",
    contrast: "nicht (.+?),? sondern (.+)",
    about: "(?:letzte|vorige)[nr]? satz|(?:den|der) satz mit|(?:eben|gerade) gesagt|durch [\\p{L}\\p{N}]+ ersetzen|^(?:beim|bei der) \\p{L}+ bitte ",
  },
  es: {
    word: "(?:no,? )?(?:perdón|perdon[ae]|disculp[ae])|corrección|digo|(?:no,? )?(?:un momento|espera|espere)|me equivoqué|me he equivocado",
    phrase: "corrijo|rectifico|mejor dicho",
    means: "quiero decir|quise decir",
    weak: "no",
    between: "(?:no,? )?(?:perdón|perdon[ae]|disculp[ae])|corrección|digo|corrijo|rectifico|mejor dicho|quiero decir|quise decir",
    restart: "(?:a ver,? )?(?:empiezo|comienzo|vuelvo a empezar|empecemos)(?: otra vez| de nuevo| de cero)?",
    erase: "(?:no,? )?(?:por favor,? )?(?:borr[ae]|tach[ae]|elimin[ae]|quit[ae]|suprim[ae]) (?:(?:esa|esta|la) (?:(?:última|anterior) )*(?:frase|oración)(?: anterior| última| entera| completa)*|(?:toda )(?:esa|esta|la) (?:última )?frase(?: anterior)?|(?:eso |esto )?(?:lo )?último|lo anterior)",
    eraseThat: "(?:no,? )?(?:borr[ae]|tach[ae]|elimin[ae]|quit[ae]) (?:eso|esto)",
    trail: "debe decir|debería decir",
    lead: "es|son|era|eran|fue|fueron|quise decir|quiero decir|(?:la fecha|la dosis|el nombre|el importe|la dirección) es",
    contrast: "no (.+?),? sino (.+)",
    about: "última frase|frase anterior|acabo de decir|^en (?:el|la) \\p{L}+ pon(?:é|er|ga|gan)? ",
  },
  fr: {
    word: "(?:non,? )?pardon|correction|excusez-moi|plutôt|(?:non,? )?attendez|je me suis trompée?",
    phrase: "je corrige|je rectifie|je me trompe|je me reprends|ou plutôt|c['’]est l['’]inverse",
    means: "(?:enfin,? )?je veux dire|(?:enfin,? )?je voulais dire",
    weak: "non|enfin",
    between: "(?:non,? )?pardon|correction|je corrige|je rectifie|ou plutôt|je veux dire",
    restart: "je (?:reprends|recommence)(?: depuis le début| du début| au début)?|(?:on )?reprend(?:s|re|ons) (?:depuis le|du|au) début",
    erase: "(?:non,? |attendez,? )?(?:effacez|efface|supprimez|supprime|rayez|retirez|retire|enlevez|enlève) (?:toute )?(?:la|cette) (?:dernière )?phrase(?: précédente| d['’]avant| entière)*",
    eraseThat: "(?:non,? )?(?:on reprend|on efface|(?:effacez|efface|supprimez|supprime|rayez) (?:ça|cela))",
    trail: "il faut lire|faut-il lire",
    lead: "c['’](?:est|était)|ce sont|je v(?:eux|oulais) dire|en fait|(?:la date|la dose|le nom|le montant|l['’]adresse) est",
    contrast: "(?:pas|non(?: pas)?) (.+?),? mais (.+)",
    about: "dernière phrase|phrase précédente|je viens de dire|(?<=[,;] ?)enfin (?:en|de|du|le|la|à|au|tous|toutes)|il faut lire",
  },
  pt: {
    word: "(?:não,? )?(?:desculpas?|desculp[ae]m?|perdão|espera|espere)|correção|opa|ops|digo|minto|me enganei|um momento",
    phrase: "ou melhor|melhor dizendo|eu corrijo|(?:deixa(?: eu)?|vou|deixe-me) corrigir(?: [\\p{L}]+){0,3}(?=[,.])|corrigindo(?: só)?(?: [\\p{L}]+){0,3}(?=[,.])",
    means: "quer dizer|quero dizer",
    weak: "não|aliás",
    bare: "aliás",
    between: "(?:não,? )?(?:desculpa|desculpe|perdão)|correção|digo|minto|ou melhor|quer dizer|quero dizer|aliás|corrigindo",
    restart: "(?:vou |deixa eu )?(?:recomeçar|recomeço|recomeçando|começar de novo|começo de novo)",
    erase: "(?:não,? )?(?:pode |favor |por favor,? )?(?:apag\\p{L}+|risc\\p{L}+|risque|tir[ae]r?|retir[ae]r?|exclu\\p{L}+|elimin\\p{L}+) (?:toda )?(?:(?:essa|esta|a) (?:última )?frase(?: anterior| inteira| toda)*|(?:essa|esta) (?:última )?parte)",
    eraseThat: "(?:não,? )?(?:pode )?(?:apag\\p{L}+|risc\\p{L}+|risque|tir[ae]r?) isso",
    trail: "deve constar|deveria ser",
    lead: "é|são|era|eram|foi|foram|na verdade|qu(?:ero|is) dizer|(?:a data|a dose|o nome|o valor|o endereço) é",
    contrast: "não (.+?),? (?:mas|e sim) (.+)",
    about: "última frase|frase anterior|acabei de dizer",
  },
  ja: {
    word: "訂正|すみません|ごめんなさい|失礼|違う|違います|いや待って|待って|(?:今|さっき|先ほど)の[^、。]{0,14}(?:は|が)(?:訂正|間違い|誤り)(?:で|です|でした)?",
    phrase: "訂正(?:します|いたします|です)|失礼(?:しました|いたしました)|じゃなくて|ではなくて|(?:言い)?間違えました",
    weak: "あ|いや|いえ",
    between: "訂正(?:します|です)?|すみません|失礼(?:しました|いたしました)?|ごめんなさい|いや|いえ|違います|違う|間違えました|もとい",
    restart: "言い直します|言い直すと|最初から(?:言い)?(?:直し|やり直し)ます",
    erase: "(?:すみません、?)?(?:今|さっき|先ほど|前|直前)の(?:一?文|文章|行|部分)?(?:は|を|ごと)?(?:全部|すべて)?(?:取り消し|取り消す|削除|なし|消し|削っ)[ぁ-ん]*",
    lead: "正しくは|正確には|(?:日付|用量|名前|金額|住所|時間)は",
    contrast: "([^、。]+?)(?:じゃなくて|ではなくて|ではなく)、?(.+)",
    about: "今の(?:一?文|話)|言い直|[にを]訂正|^(?:左|右)でした",
  },
  ko: {
    word: "정정|죄송합니다|죄송해요|잠깐만요?|잠시만요|(?:제가 )?[가-힣]{1,6}(?:을|를) 잘못 [가-힣]{1,3}(?:네요|습니다|어요)|단위가 [가-힣]+네요",
    phrase: "정정합니다|정정할게요|정정하겠습니다|정정해서|(?:아,? )?(?:제가 )?(?:잘못 말|말을 잘못)(?:했네요|했습니다|했어요)",
    weak: "아니요?|아니 아니|그게 아니라|아 참|아",
    between: "아니(?:요|다|야|고)?|아 참|정정(?:합니다|하면|해서)?|죄송합니다|잘못 말했습니다",
    restart: "다시 (?:할게요|말할게요|말씀드리면|하겠습니다)|처음부터 다시(?: 할게요)?",
    erase: "(?:아니다?,? )?(?:방금|마지막|앞|그|이) ?문장(?:은|는|을|를)? ?(?:전부 |통째로 |모두 )?(?:취소|삭제|빼|지워|없던 (?:걸|것으)로)(?:하고|합니다|할게요|고)?(?: ?해)?(?: ?(?:주세요|주십시오|줘요?))?|(?:방금|마지막) ?(?:말|거|건)(?:은|는|을|를)? ?(?:취소|삭제|빼|지워)(?:하고|합니다|할게요|고)?(?: ?해)?(?: ?(?:주세요|주십시오|줘요?))?",
    lead: "정확히는|사실은|(?:성함|이름|날짜|금액|용량|시간|주소)(?:은|는|이|가)",
    contrast: "([^,.]+?)(?:이|가)? 아니라,? (.+)",
    about: "방금 (?:문장|말)|그 문장|좌우 정정|(?:으로|로) (?:고쳐|정정해) ?(?:주세요|주십시오)",
  },
  zh: {
    word: "更正(?:一下)?|啊?不對|啊?不对|我?(?:剛才|剛剛|刚才|刚刚)?[看說講说讲念唸讀][錯错]了?|抱歉|對不起|对不起|不好意思|啊不是|[喔哦啊]不|等一下|等等|[啊]?，?我[念唸看讀]到[^，。]{1,8}了",
    phrase: "應該說|应该说",
    weak: "不是|不|欸|誒",
    between: "啊?不[對对]|更正(?:一下)?|[說说講讲]錯了?|[說说講讲]错了?|抱歉|[對对]不起|不好意思|[喔哦啊]不",
    restart: "(?:我)?重[講讲說说來来](?:一次|一遍)?|(?:我)?再[講讲說说]一[次遍]",
    erase: "(?:不，?)?(?:剛剛|剛才|刚刚|刚才|剛|上面|前面|最後|最后)?(?:那|這|这|上一|前一)?(?:整|一)?句(?:話|话)?(?:請|请)?(?:全部|都)?(?:刪掉|刪除|删掉|删除|劃掉|不要(?:寫|写|了)?|取消)[吧了]?",
    lead: "(?:地址|名字|日期|金額|金额|劑量|剂量|時間|时间)?(?:應該是|应该是|是)",
    contrast: "不是([^，。]+?)，?(?:而)?是(.+)",
    about: "[剛刚上][剛才刚]?那?一?句|^改一下|[那這这][邊边]改成",
  },
};

const cuesOf = (language: string | null): Cues | null => CUES[(language ?? "").toLowerCase().split("-")[0]!] ?? null;

const PAUSE = ",，、;；:…–—\\-";
const STOP = ".!?。！？";
/* A hyphen inside a word is no pause: "no-show", "non-smoker". */
const PAUSED = `(?:[${PAUSE.replace("\\-", "")}]|(?<=\\s)-|-(?=\\s|$))`;
const END = "(?![\\p{L}\\p{N}])";
const ENDS_PAUSED = new RegExp(`[\\s${PAUSE}]+$`, "u");
/* "Delete that last sentence, I mixed up the notes." */
const REASON = "(?:,? (?:que|porque|because|parce que|car|weil|denn|since)(?![\\p{L}])[^.!?]*)?";

export interface Cue {
  kind: "fix" | "weak" | "bare" | "restart" | "erase";
  /** Where the words before it end, and where the words after it begin. */
  from: number;
  to: number;
  /** Where the right words end, when the cue comes after them. */
  until?: number;
  /** A new sentence or a new line begins with it. */
  opens: boolean;
}

const SAID = /(?:^|[^\p{L}])(?:said|says|say|told (?:me|him|her|us|them)|answered|replied|sagte?|meinte|antwortete|dijo|dice|dicen|respondió|contestó|dit|répond|répondu|disse|diz|respondeu)$/iu;

/* "Quand je parle du dépôt, je veux dire …" says what a word stands for. */
const DEFINES = /^\s*(?:when|if|by|wenn|mit|unter|cuando|al|por|si|quand|par|quando|se)(?![\p{L}])/iu;
const THAT = "(?![\\s,]*(?:that|what|how|dass|was|wie|qu(?:e|['’])|o que|lo que|ce que)(?![\\p{L}]))";

/** Whether a quotation is still open here: what somebody else said is not the speaker's own correction. */
function quoted(text: string, at: number): boolean {
  let open = false;
  for (const c of text.slice(0, at)) {
    if ("„«「『".includes(c)) open = true;
    else if ("»」』”".includes(c)) open = false;
    else if (c === "“" || c === "\"") open = !open;
  }
  return open;
}

/** Where to look on after a cue. Words that close a sentence ("it should read 40") are found from the very start only, so from there on they are not found again. */
export const past = (cue: Cue): number => cue.to || 1;

/** The first thing taken back in a text, looking from `after` on. */
export function findCue(text: string, language: string | null, after = 0): Cue | null {
  const cues = cuesOf(language);
  if (!cues) return null;
  const cjk = /^(?:ja|zh)/i.test(language!);
  const trail = cues.trail && !after ? compiled(`\\s*${PAUSED}[${PAUSE}\\s]*(?:${cues.trail})[\\s${STOP}]*$`, "iu").exec(text) : null;
  if (trail && !lastSentence(text.slice(0, trail.index))) return { kind: "fix", from: 0, to: 0, until: trail.index, opens: true };
  const before = `(^|[${STOP}]|${PAUSED})(\\s*)`;
  const then = `[\\s${PAUSE}${STOP}]*`;
  const both = `(?=\\s*(?:[${STOP}]|${PAUSED})|$)`;
  const end = cjk ? "" : END;
  const kinds: [Cue["kind"], string | undefined, string][] = [
    ["erase", cues.erase, `${end}${REASON}`],
    ["erase", cues.eraseThat, both],
    ["restart", cues.restart, both],
    ["fix", cues.phrase, end],
    ["fix", cues.means, end + THAT],
    ["fix", cues.word, both],
    ["weak", cues.weak, /^ko/i.test(language!) ? "(?=[\\s,，.])" : both],
    ["bare", cues.bare, "(?=\\s)"],
  ];
  /* "Sorry, correction.", "Sorry, scratch that.": said one after the other they are one. */
  const longer: [Cue["kind"], string][] = kinds.flatMap(([kind, words, tail]) => (words && kind !== "bare" && words !== cues.means ? [[kind === "weak" ? "fix" : kind, `^(?:${words})${tail}${then}`] as [Cue["kind"], string]] : []));
  let best: Cue | null = null;
  for (const [kind, words, tail] of kinds) {
    if (!words) continue;
    const re = compiled(`${before}(?:${words})${tail}${then}`, "giu");
    re.lastIndex = after;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (best && m.index >= best.from) break;
      const said = text.slice(0, m.index);
      const opens = m[1] === "" || STOP.includes(m[1]!);
      const sentence = said.slice(lastSentence(said));
      if (quoted(text, m.index + 1) || (kind === "weak" && SAID.test(said.trimEnd())) || (kind === "bare" && opens) || (words === cues.means && DEFINES.test(sentence))) {
        re.lastIndex = m.index + 1;
        continue;
      }
      let [meant, to] = [kind, m.index + m[0].length];
      for (let n = 0; meant === "fix" && n < 3; n++) {
        const next = longer.map(([k, source]) => [k, compiled(source, "iu").exec(text.slice(to))?.[0].length ?? 0] as const).find(([, length]) => length);
        if (!next) break;
        meant = next[0];
        to += next[1];
      }
      const lead = compiled(`^(?:${cues.lead})${cjk ? "" : "(?=\\s)"}\\s*`, "iu").exec(text.slice(to));
      best = { kind: meant, from: m.index, to: to + (lead?.[0].length ?? 0), opens };
      break;
    }
  }
  return amidAmounts(text, language!, cues, after, best?.from ?? Infinity) ?? best;
}

/** "600 no 400 milligrams": dictated fast, or written down without its commas. */
function amidAmounts(text: string, language: string, cues: Cues, after: number, until: number): Cue | null {
  if (!cues.between) return null;
  const spaced = !/^(?:ja|zh)/i.test(language);
  const re = compiled(`${spaced ? "(?<![\\p{L}])" : ""}(?:${cues.between})${spaced ? END : ""}[\\s${PAUSE}]*`, "giu");
  re.lastIndex = after;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const from = text.slice(0, m.index).replace(ENDS_PAUSED, "").length;
    if (from >= until) return null;
    /* "No 12" and "No. 12" are numbers of things. */
    if (/^No\s/.test(m[0]) || quoted(text, m.index)) continue;
    const [left, right] = [tokens(text.slice(0, from), language), tokens(text.slice(m.index + m[0].length), language)];
    if ((right[0]?.kind === "article" ? right[1] : right[0])?.kind === "number" && left.slice(-3).some((t) => t.kind === "number")) return { kind: "weak", from, to: m.index + m[0].length, opens: false };
  }
  return null;
}

/** "She paid 1100, no, sorry." and a pause to look it up: where the words that take it back begin when the right ones are still to come. A bare "No." may also be an answer. */
export function brokenOff(text: string, language: string | null): { from: number; sure: boolean; weak: boolean; unpaused?: true } | null {
  const cues = cuesOf(language);
  if (!cues) return null;
  const nothing = (from: number) => !/[\p{L}\p{N}]/u.test(text.slice(from));
  for (let cue = findCue(text, language); cue; cue = findCue(text, language, past(cue))) {
    if ((cue.kind === "fix" || cue.kind === "weak") && cue.until === undefined && nothing(cue.to)) return { from: cue.from, sure: cue.kind === "fix" || !cue.opens, weak: cue.kind === "weak" };
  }
  if (!cues.between) return null;
  const last = compiled(`${/^(?:ja|zh)/i.test(language!) ? "" : "(?<![\\p{L}])"}(?:${cues.between})[\\s${PAUSE}${STOP}]*$`, "iu").exec(text);
  return last && !quoted(text, last.index) && tokens(text.slice(0, last.index), language!).slice(-2).some((t) => t.kind === "number") ? { from: last.index, sure: true, weak: true, unpaused: true } : null;
}

/** Words that speak of the dictation itself: "correction to the date on the report", "just now I said". */
export function speaksOfDictation(text: string, language: string | null): boolean {
  const cues = cuesOf(language);
  return !!cues && compiled(cues.about, "iu").test(text);
}

/** Words that speak of the dictation itself, or two sides or units in one breath ("8 centimetres, millimetres,"): for a person to look at. */
export function speaksOfItself(text: string, language: string | null): boolean {
  if (!cuesOf(language)) return false;
  if (speaksOfDictation(text, language)) return true;
  return [...text.matchAll(/([\p{L}]+)[,，、]\s*([\p{L}]+)(?=\s*[,，、.。])/gu)].some(([, a, b]) => ONE_OF.some((f) => f.test(fold(a!)) && f.test(fold(b!)) && fold(a!) !== fold(b!)));
}

interface Token {
  key: string;
  start: number;
  end: number;
  kind: "number" | "article" | "word";
}

const ARTICLES = "one|eine?[nmrs]?|un[oa]?|une|uma?";
const KOREAN_COUNTS = "한|두|세|네|반|다섯|여섯|일곱|여덟|아홉|열|스무";
/* Days and weeks named by how far they are. One of them holds the name of another, so each is one word: "the day before yesterday, sorry, yesterday". */
const NEAR = "(?:the )?day (?:before yesterday|after tomorrow)|(?:the )?(?:week|month|year) (?:before last|after next)|(?:last|this|next) (?:week|month|year)|avant-hier|apr[èe]s-demain|antes de (?:ayer|ontem)|pasado mañana|depois de amanhã";
const NEAR_HAN = "一昨[日年]|明[々明]?[後后]日|[昨今明][日天]|大?[前後后]天|再?来[週月年]|先々[週月]|先[週月]|今[週月年]|[昨去前明後]年|[上下]+[個个]?(?:[週周月]|星期|禮拜|礼拜)|[本這这][個个]?(?:[週周月]|星期|禮拜|礼拜)";
const WEEKDAY_HAN = "(?<![每一两兩])(?:星期|週|周|禮拜|礼拜)[一二三四五六日天](?!次)";
const KIN_HAN = "義理の[父母兄弟姉妹]|(?:外?曾?祖|岳|伯|叔|姑|舅|姨|繼|继|養|养)[父母]|[父母](?:[親亲]|さん)?";
const DIGITS = "[£$€¥₩]?[\\d０-９][\\d０-９.,:]*(?<![.,:])%?";
/* The first group is a number, the second an article. No named groups: Hermes leaves `groups` undefined. */
const LATIN = new RegExp(`(?<![\\p{L}])(?:${NEAR})(?![\\p{L}])|((?:(?:a )?quarter|half) (?:past|to) (?:${DIGITS}|${NUMBER_WORDS})(?![\\p{L}\\p{N}])|${DIGITS}|(?:${NUMBER_WORDS})(?![\\p{L}\\p{N}])(?:(?:\\s+(?:and|und|y|e|et)\\s+|\\s+|-)(?:${NUMBER_WORDS}|${ARTICLES})(?![\\p{L}\\p{N}]))*)|((?:${ARTICLES})(?![\\p{L}\\p{N}]))|([\\p{L}\\p{M}\\p{N}]+(?:['’.](?=\\p{L}))?)`, "giu");
const HAN = new RegExp(`${NEAR_HAN}|${WEEKDAY_HAN}|${KIN_HAN}|${/([\d０-９][\d０-９.,:]*(?:[十百千万萬億]+(?:[\d０-９][\d０-９.,:]*)?)*|[〇一二三四五六七八九十百千万萬億半両兩]+)|(?:[A-Za-z]+|[ァ-ヺー]+|公分|毫米|公[釐厘]|厘米|公尺|毫克|微克|公克|公斤|毫升|公升|小[時时]|分[鐘钟]|[\p{L}ー])/u.source}`, "gu");
const HANGUL = new RegExp(`(\\d[\\d.,:]*(?:[만천백억]+(?:\\d[\\d.,:]*)?)*|(?:${KOREAN_COUNTS})(?=\\s))|(?:[\\p{L}]+)`, "gu");

const fold = (s: string) => foldDiacritics(s.normalize("NFKC").toLowerCase()).replace(/['’.]$/, "");

function tokens(text: string, language: string): Token[] {
  const re = /^(?:ja|zh)/i.test(language) ? HAN : /^ko/i.test(language) ? HANGUL : LATIN;
  return [...text.matchAll(re)].map((m) => ({
    key: fold(m[0]),
    start: m.index,
    end: m.index + m[0].length,
    kind: m[1] !== undefined ? "number" : m[2] !== undefined ? "article" : "word",
  }));
}

/* Words that stand for one another in the same place of a sentence, without accents. */
const FAMILIES = [
  "left|right|both|links|rechts|(?:link|recht|beid)e[nmrs]?|izquierd[oa]s?|derech[oa]s?|amb[oa]s|gauches?|droite?s?|esquerd[oa]s?|direit[oa]s?|左|右|왼쪽|오른쪽|양쪽|왼|오른",
  "upper|lower|ober(?:e[nmrs]?)|unter(?:e[nmrs]?)|superior(?:es)?|inferior(?:es)?|superieure?s?|inferieure?s?|上|下|위|아래",
  "mornings?|afternoons?|evenings?|nights?|noon|midnight|bedtime|morgens?|vormittags?|mittags?|nachmittags?|abends?|nachts?|mananas?|tardes?|noches?|matins?|midi|apres-midi|soirs?|nuits?|manhas?|noites?|朝|昼|夕|晩|夜|早|中|晚|아침(?:에)?|점심(?:에)?|저녁(?:에)?|밤(?:에)?",
  "before|after|vor|nach|antes|despues|avant|apres|depois|前|後|后|전|후|오전|오후",
  `today|tomorrow|yesterday|heute|(?:über|uber)?morgen|(?:vor)?gestern|hoy|manana|(?:ante)?ayer|aujourd|demain|hier|hoje|amanha|(?:ante)?ontem|今|明|昨|오늘|내일|모레|어제|그제|그저께|${foldDiacritics(NEAR)}|${NEAR_HAN}`,
  KIN_HAN,
  "(?:mon|tues|wednes|thurs|fri|satur|sun)days?|(?:mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|lunes|martes|miercoles|jueves|viernes|sabado|domingo|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|segunda|terca|quarta|quinta|sexta|(?:월|화|수|목|금|토|일)요일(?:에)?",
  "january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|marz|mai|juni|juli|oktober|dezember|enero|febrero|marzo|abril|mayo|junio|julio|agosto|sept?iembre|octubre|noviembre|diciembre|janvier|fevrier|mars|avril|juin|juillet|aout|septembre|octobre|novembre|decembre|janeiro|fevereiro|marco|maio|junho|julho|setembro|outubro|novembro|dezembro",
  "天|週|周|小時|小时|分鐘|分钟|日間|週間|days?|weeks?|months?|years?|tagen?|wochen?|monaten?|jahren?|dias?|semanas?|mes(?:es)?|anos?|jours?|semaines?|mois|ans?|annees?",
  "(?:centi|milli|kilo)?met(?:er|re)s?|(?:zenti|milli)meter|(?:centi|mili|milli)?metros?|centimetres?|cm|mm|センチ(?:メートル)?|ミリ(?:メートル)?|(?:센티|밀리)미터(?:입니다)?|센티|밀리|公分|毫米|公釐|公厘|厘米|公尺",
  "(?:milli)?lit(?:er|re)s?|(?:mili)?litros?|ml|毫升|公升|밀리리터|리터",
  "毫克|微克|公克|公斤|ミリグラム|マイクログラム|グラム|밀리그램|마이크로그램|그램|milligrams?|micrograms?|grams?|(?:milli|mikro)?gramm|(?:mili|micro)?gram[oa]s?|(?:milli|micro)?grammes?|mg|g|mcg|µg",
].map((words) => new RegExp(`^(?:${words})$`, "u"));

/* The sides and the units of length: one after the other they are never a list. */
const ONE_OF = [FAMILIES[0]!, FAMILIES.find((f) => f.test("mm"))!, FAMILIES.find((f) => f.test("mg"))!];

/* "Del fondo, mejor dicho, de la entrada": the same preposition, grown together with its article or not. */
const PREPOSITIONS = ["de|del|du|des|do|da|dos|das|d", "a|al|au|aux|ao|aos|as|an|am", "em|no|na|nos|nas|in|im|ins", "zu|zum|zur", "von|vom", "por|pelo|pela", "the|der|die|das|dem|den|el|la|los|las|le|les|o|os"].map((w) => new RegExp(`^(?:${w})$`));

/** "Omeprazole" and "pantoprazole", "솔비내로" and "달비내로": names that are taken for one another sound alike. */
function alike(a: string, b: string): boolean {
  const least = /[a-z]/.test(a) ? 5 : 3;
  if (a.length < least || b.length < least) return false;
  let row = new Array<number>(b.length + 1).fill(0);
  for (const c of a) row = row.reduce<number[]>((next, _, j) => (j ? [...next, c === b[j - 1] ? row[j - 1]! + 1 : Math.max(row[j]!, next[j - 1]!)] : [0]), []);
  return row[b.length]! / Math.max(a.length, b.length) >= 0.55;
}

const inFamily = (t: Token): boolean => FAMILIES.some((f) => f.test(t.key));
/* "Noite" and "ontem" sound alike, but one is a time of day and the other a day. */
const swaps = (a: Token, b: Token): boolean =>
  (a.kind !== "word" && b.kind !== "word") || (a.kind === "word" && b.kind === "word" && (FAMILIES.some((f) => f.test(a.key) && f.test(b.key)) || (!(inFamily(a) && inFamily(b)) && alike(a.key, b.key))));
const linked = (a: Token, b: Token): boolean => PREPOSITIONS.some((p) => p.test(a.key) && p.test(b.key));
const joins = (t: Token): boolean => t.kind === "article" || PREPOSITIONS.some((p) => p.test(t.key));
const COPULA = /(?:입니다|이에요|예요|이요|요|でした|です|だ|的)$/u;

/* A Korean noun carries its particle, and the verb "to be": "원", "원을" and "원입니다" are the same word. */
const equal = (a: Token, b: Token): boolean => {
  if (a.key === b.key) return true;
  if (!/^[가-힯]+$/.test(a.key + b.key) || a.kind !== b.kind) return false;
  const [x, y] = [a.key.replace(COPULA, ""), b.key.replace(COPULA, "")];
  return !!x && !!y && Math.abs(x.length - y.length) <= 2 && (x.startsWith(y) || y.startsWith(x));
};

/* "Links" and "linken" are one side, "report" and "reports" one word, and a name `now` says too was not the wrong one. */
const differ = (a: Token, b: Token, now: readonly Token[]): boolean => {
  const [x, y] = [a.key.replace(COPULA, ""), b.key.replace(COPULA, "")];
  if (a.kind === "number" || b.kind === "number") return a.kind === b.kind && x !== y;
  if (a.kind === "article" || b.kind === "article") return false;
  if (FAMILIES.some((f) => f.test(x) && f.test(y))) return x.slice(0, 3) !== y.slice(0, 3);
  return !(inFamily(a) || inFamily(b)) && !x.startsWith(y) && !y.startsWith(x) && alike(x, y) && !now.some((t) => equal(t, b));
};

/**
 * The line a correction speaks of when it stays as it was spoken: the one that says something else in the same place
 * ("76 euros" for "make the amount 67 euros") and shares the most words with it, or else the line just before. Read on
 * their own the two contradict each other, so both are for a person to look at. -1 when no line does.
 */
export function speaksAbout(correction: string, earlier: readonly string[], language: string): number {
  const now = tokens(correction, language);
  const terms = evidenceTerms(correction);
  /* A Korean word carries its particle: "도면" and "도면이". */
  const inCommon = (line: string, was: readonly Token[]) =>
    /^ko/i.test(language) ? now.filter((t) => t.kind === "word" && t.key.length > 1 && was.some((w) => equal(t, w))).length : [...evidenceTerms(line)].filter((t) => terms.has(t)).length;
  let last = earlier.length - 1;
  while (last >= 0 && !earlier[last]) last--;
  let [best, most] = [-1, 0];
  for (let i = last; i >= 0; i--) {
    const was = tokens(earlier[i]!, language);
    const shared = inCommon(earlier[i]!, was);
    if (shared <= most && !(i === last && !shared)) continue;
    if (now.some((t) => !was.some((w) => equal(t, w)) && was.some((w) => differ(t, w, now)))) [best, most] = [i, shared];
  }
  return best;
}

interface Fit {
  same: number;
  swapped: number;
  free: number;
}
const fit = (a: readonly Token[], b: readonly Token[]): Fit => {
  const f = { same: 0, swapped: 0, free: 0 };
  a.forEach((t, i) => void (equal(t, b[i]!) || linked(t, b[i]!) ? f.same++ : swaps(t, b[i]!) ? f.swapped++ : f.free++));
  return f;
};
const worth = (f: Fit) => 2 * f.same + 1.5 * f.swapped - f.free;

const ENDS = new RegExp(`[\\s${PAUSE}${STOP}]+$`, "u");
const NEGATED = /(?:(?<![\p{L}])(?:not|never|nicht|kein\p{L}*|nie|pas|não|nem|sem|nunca|ohne|without|sans|sin|안|못)|[沒没]有?|[不未無无])\s*$/iu;
/* In Portuguese "no" is "in the", in French a number. */
const negated = (before: string, language: string): boolean => NEGATED.test(before) || (/^(?:en|es)/i.test(language) && /(?<![\p{L}])no\s*$/iu.test(before));
const upper = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

const isWeak = (kind: Cue["kind"]) => kind === "weak" || kind === "bare";

/** "Dr Mayes" + "Dr Hayes at the surgery": where the words after the cue stand for the last words before it; -1 when that is not plain. */
function takesOver(left: string, right: string, language: string, kind: Cue["kind"]): number {
  const [l, r] = [tokens(left, language), tokens(right, language)];
  const han = /^(?:ja|zh)/i.test(language);
  let best = { at: -1, worth: 0 };
  for (let k = 1; k <= Math.min(l.length, r.length, han ? 12 : 7); k++) {
    const f = fit(l.slice(-k), r.slice(0, k));
    const [from, to] = [l[l.length - k]!, r[0]!];
    if (!f.swapped && !l.slice(-k).some((t, i) => equal(t, r[i]!) && !joins(t))) continue;
    if (f.free > (han ? f.same / 2 : Math.min(2, f.same))) continue;
    /* "Du dépôt" against "le dépôt": another case, another part of the sentence. */
    if (!han && joins(from) !== joins(to) && !equal(from, to)) continue;
    if (kind === "bare" && !(f.free === 0 && f.swapped) && !(f.same > 1 && f.free < 2)) continue;
    /* "She said, no, she would not pay." restarts a sentence, it corrects nothing. */
    if (isWeak(kind) && k === l.length && !f.swapped && (f.same < 2 || f.free > 1)) continue;
    if (worth(f) > best.worth) best = { at: from.start, worth: worth(f) };
  }
  if (han || best.at < 0) return best.at;
  /* "The upper left arm" + "the left arm", "in the left arm" + "the lower left arm": it is taken up again at its own first word. */
  const at = l.findIndex((t) => t.start === best.at);
  const again = equal(l[at]!, r[0]!) || swaps(l[at]!, r[0]!) || linked(l[at]!, r[0]!) ? at : at > 0 && equal(l[at - 1]!, r[0]!) ? at - 1 : l.findIndex((t, i) => i > at && equal(t, r[0]!));
  return again < 0 ? best.at : l[again]!.start;
}

/** "To the lab at Ridge Road" + "to the clinic": where the sentence is taken up again with the same word, a few words back. */
function takesUp(left: string, right: string, language: string, kind: Cue["kind"]): number {
  const [l, r] = [tokens(left, language), tokens(right, language)];
  if (!l.length || !r.length) return -1;
  const han = /^(?:ja|zh)/i.test(language);
  const reach = l.slice(-(han ? 14 : 8));
  const head = han && !inFamily(r[0]!) ? 2 : 1;
  for (let i = reach.length - head; i >= 0; i--) {
    if (isWeak(kind) && reach[i] === l[0]) continue;
    const meets = reach.slice(i, i + head).every((t, n) => r[n] && (equal(t, r[n]) || (!han && linked(t, r[n]!))));
    /* Every sentence is full of "the" and "of": those only count right before the cue. */
    if (!meets || (!han && joins(reach[i]!) && i < reach.length - 4)) continue;
    /* A sum or a dose may only go when another one comes. */
    const lost = amountsOf(left.slice(reach[i]!.start)).length > 0 && !amountsOf(right).length;
    return lost ? -1 : reach[i]!.start;
  }
  return -1;
}

/** "Let me start again": the sentence from where it now begins the same; null when it begins in another way. */
function anew(sentence: string, right: string, language: string): string | null {
  const [l, r] = [tokens(sentence, language), tokens(right, language)];
  let best = { at: -1, run: 0 };
  for (let i = 0; i < l.length; i++) {
    let run = 0;
    while (r[run] && l[i + run] && equal(l[i + run]!, r[run]!)) run++;
    if (run > best.run && (i === 0 || run > 1 || !joins(l[i]!))) best = { at: i, run };
  }
  if (best.at < 0) return null;
  return best.at ? sentence.slice(0, l[best.at]!.start) + right : upper(right);
}

/** "Not Thursday but Friday": the one put in the other's place; null when it does not stand there exactly once. */
function contrasted(sentence: string, right: string, language: string): string | null {
  const m = compiled(`^${cuesOf(language)!.contrast}$`, "iu").exec(right.trim().replace(ENDS, ""));
  if (!m) return null;
  const [was, is] = [m[1]!.trim().toLowerCase(), m[2]!.trim().replace(COPULA, "")];
  const at = sentence.toLowerCase().indexOf(was);
  if (!was || !is || at < 0 || sentence.toLowerCase().includes(was, at + 1) || tokens(is, language).length > tokens(was, language).length + 2) return null;
  return sentence.slice(0, at) + is + sentence.slice(at + was.length);
}

/** "Lease runs to 30 June." + "31 July": the words put in their place, the rest of the sentence kept; null when the place is not plain. */
function putInto(earlier: string, right: string, language: string, strict: boolean): string | null {
  const p = tokens(earlier, language);
  const said = right.replace(ENDS, "").replace(COPULA, "");
  const r = tokens(said, language);
  if (!r.length || !p.length || (strict && r.length > 6 && !CJK.test(said))) return null;
  const places: { at: number; worth: number }[] = [];
  for (let i = 0; i + r.length <= p.length; i++) {
    const f = fit(p.slice(i, i + r.length), r);
    if ((!f.same && !f.swapped) || f.free > (strict ? 0 : Math.floor(f.same / 2)) || f.swapped + f.free === 0) continue;
    places.push({ at: i, worth: worth(f) });
  }
  places.sort((a, b) => b.worth - a.worth);
  if (!places.length || (places[1] && places[1].worth === places[0]!.worth)) return null;
  const at = places[0]!.at;
  if (at && equal(p[at - 1]!, r[0]!) && !equal(p[at]!, r[0]!)) return null;
  let out = earlier;
  for (let n = r.length - 1; n >= 0; n--) {
    const t = p[at + n]!;
    if (!equal(t, r[n]!)) out = out.slice(0, t.start) + said.slice(r[n]!.start, r[n]!.end) + out.slice(t.end);
  }
  return out;
}

const ASKED = /[?？]\s*$|(?:か|니까|[吗嗎])[。.]?\s*$/u;

const lower = (s: string) => s.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
/* "Antes del 13", "au 13": the article is in the word already. */
const STARTS = /^(?:from|since|ab|vom|seit|desde|a partir|à partir|depuis|dès|du)(?![\p{L}])/iu;
const HOLDS_ARTICLE = /(?:del|al|[dn][ao]|[ad]u|jusqu['’]au)$/iu;

/** "In the right knee, sorry, in the left": one word gives way to the other of its kind, and what stands between stays. */
function inItsPlace(sentence: string, right: string, language: string): string | null {
  const said = right.replace(ENDS, "");
  const r = tokens(said, language);
  const [leads, word] = [r.slice(0, -1), r[r.length - 1]];
  const family = word?.kind === "word" && leads.length && leads.length < 4 ? FAMILIES.find((f) => f.test(word.key)) : undefined;
  if (!word || !family) return null;
  const p = tokens(sentence, language);
  const at = p.map((t) => family.test(t.key)).lastIndexOf(true);
  if (at < 0 || negated(sentence.slice(0, p[at]!.start), language)) return null;
  const led = p.slice(0, at).some((t, i) => at - i - leads.length < 3 && leads.every((x, n) => p[i + n] && i + n < at && (equal(p[i + n]!, x) || linked(p[i + n]!, x))) && p.slice(i + leads.length, at).every((x) => x.kind === "word"));
  return led ? sentence.slice(0, p[at]!.start) + said.slice(word.start, word.end) + sentence.slice(p[at]!.end) : null;
}

const FROM = /(?<![\p{L}])(?:from|since|ab|seit|desde|a partir|à partir|depuis|dès|(?:vom|del?|d[ou])(?=\s+(?:dia\s+)?\d))(?![\p{L}])|[從从自]|から|부터/iu;
const UNTIL = /(?<![\p{L}])(?:until|till|bis|hasta|até)(?![\p{L}])|jusqu|[到至]|まで|迄|까지/iu;
/** "From 3 May, sorry, until 5 May.": the other end of the time, not the right one. */
function otherEnd(sentence: string, right: string): boolean {
  const said = /^[^,，、.。]{0,24}/u.exec(right)![0];
  const [from, until] = [FROM.test(said), UNTIL.test(said)];
  return from !== until && (from ? UNTIL.test(sentence) && !FROM.test(sentence) : FROM.test(sentence) && !UNTIL.test(sentence));
}

/** "By Friday, 13 November." + "By Monday, the 16th of November, we give them 14 days.": the only day of a sentence gives way to the one said for it, however each is put; null when its place is not plain. */
function redated(sentence: string, right: string, language: string, kind: Cue["kind"]): string | null {
  const [was, another] = daysIn(sentence, language);
  const now = daysIn(right, language)[0];
  if (!was || another || !now || now.start || negated(sentence.slice(0, was.start), language)) return null;
  if (was.by && now.by && STARTS.test(was.by) !== STARTS.test(now.by)) return null;
  /* "Na segunda e volta na sexta para exames": two days, though a day alone may be "the second". */
  if (/^pt/i.test(language) && (sentence.match(/(?<![\p{L}])(?:segunda|terça|quarta|quinta|sexta)(?![\p{L}])/giu) ?? []).length > 1) return null;
  const [after, more] = [sentence.slice(was.end), right.slice(now.end)];
  const goesOn = /[\p{L}\p{N}]/u.test(more.replace(ENDS, "").replace(COPULA, ""));
  /* What follows the new day belongs behind it only when the old one ended its sentence and both are led in by the same word. */
  if (goesOn && (kind !== "fix" || /[\p{L}\p{N}]/u.test(after) || !/^\s*[,，、]/u.test(more) || !now.by || fold(now.by) !== fold(was.by))) return null;
  const keeps = Boolean(was.by && !now.by);
  const plain = keeps && (Boolean(was.the) || /^de/i.test(language) || HOLDS_ARTICLE.test(was.by));
  const [from, begins] = [keeps ? was.day : was.start, plain ? now.day : now.start];
  const said = right.slice(begins, now.end);
  /* A day of the week is a name in English and German. */
  const small = begins < now.day || /^(?:es|fr|pt)/i.test(language) ? lower(said) : said;
  return `${sentence.slice(0, from)}${from ? small : upper(said)}${goesOn ? more : after}`;
}

const SHORTENED = /(?:^|[^\p{L}])(?:\d+|dr|mr|mrs|ms|st|prof|nr|bzw|ca|z|b|sr|sra|dra|m|mme|no|art|abs)$/iu;

/** Where the last sentence of a text begins. */
function lastSentence(text: string): number {
  let at = 0;
  for (const m of text.matchAll(/[.!?](?=\s+\S)|[。！？](?=\S)/gu)) if (!SHORTENED.test(text.slice(0, m.index))) at = m.index + m[0].length;
  return at + /^\s*/.exec(text.slice(at))![0].length;
}
const firstSentence = (text: string): number => {
  for (const m of text.matchAll(/[.!?](?=\s+\S)|[。！？](?=\S)/gu)) if (!SHORTENED.test(text.slice(0, m.index))) return m.index + m[0].length;
  return text.length;
};

export interface Taken {
  /** The line before, when the words belonged there. */
  earlier?: string;
  text: string;
  /** One day was put in the place of another: the rest of the sentence is untouched. */
  dated?: true;
}

/** "In the morning, no, sorry." "In the evening she takes a statin.": the next finding, not the right words. A correction puts one word in the place of another, and only after an amount does the sentence go on. */
function wordForWord(was: string, now: string, language: string, goesOn: boolean): boolean {
  /* "14th": the end of a number, not a word. */
  const read = (text: string) => tokens(text.replace(ENDS, "").replace(COPULA, ""), language).filter((t, i, all) => t.kind !== "word" || all[i - 1]?.kind !== "number" || all[i - 1]!.end !== t.start || CJK.test(t.key));
  const left = read(now);
  const lost = read(was).filter((t) => {
    const same = left.findIndex((x) => equal(x, t));
    if (same >= 0) left.splice(same, 1);
    return same < 0;
  });
  const plain = (t: Token) => t.kind === "word" && !joins(t) && !inFamily(t);
  const gained = left.filter(plain);
  for (const t of lost.filter(plain)) {
    const instead = gained.findIndex((g) => alike(t.key, g.key));
    if (instead < 0) return false;
    gained.splice(instead, 1);
  }
  return goesOn || !gained.length;
}

/** "Metoprolol 50 in the morning, no." "Metoprolol 25 in the evening.": the next of a row, which begins like the one before. */
function beginsLike(said: string, next: string, language: string): boolean {
  const [a, b] = [said.slice(lastSentence(said)), next].map((text) => tokens(text, language).filter((t) => t.kind !== "article"));
  const head = /^(?:ja|zh)/i.test(language) ? 2 : 1;
  return a!.length >= head && a!.slice(0, head).every((t, i) => t.kind === "word" && b![i]?.key === t.key);
}

/** The words after a correction that broke off, when they may well be the right ones and could not be put in their place: for a person to look at. */
export function mayCorrect(broken: string, next: string, language: string): boolean {
  const said = tokens(next.slice(0, firstSentence(next)), language);
  const first = said[0];
  if (!first) return false;
  if (first.kind === "number" || inFamily(first) || (said.length <= 4 && joins(first))) return true;
  const terms = [...evidenceTerms(broken)];
  return terms.length > 0 && sourceShare(terms, [next]) >= 0.5;
}

/** A line that broke off (`brokenOff`) and the line that brings the right words: the first one put right, and what is left of the second. */
export function carriedOver(broken: string, next: string, earlier: string | null, language: string): { right: string; rest: string } | null {
  const off = brokenOff(broken, language);
  if (!off) return null;
  const said = broken.slice(0, off.from);
  const about = said.trim() ? said : (earlier ?? "");
  /* A weak "no" is as often an answer, or the end of one finding in a row. */
  if (off.weak && (ASKED.test(about) || beginsLike(about, next, language))) return null;
  const end = firstSentence(next);
  const first = tokens(next.slice(0, end), language)[0];
  /* A new line starts with a capital: "bis zum 12., Korrektur." "Zum 14. November." */
  const words = first && (first.kind === "number" || joins(first)) ? next[0]!.toLowerCase() + next.slice(1, end) : next.slice(0, end);
  const whole = `${off.unpaused ? broken.replace(ENDS, "") : broken}${/^(?:ja|zh)/i.test(language) ? "" : " "}${words}`;
  const cue = findCue(whole, language, off.from);
  const taken = cue && takeBack(whole, cue, earlier, language);
  if (!taken) return null;
  const right = taken.earlier ?? taken.text;
  /* Nothing kept of the first line: the second then has to say the same thing again, not go on to the next one. */
  if (fold(right) === fold(words) && sourceShare([...evidenceTerms(said)], [words]) < 0.5) return null;
  if (!taken.dated && !wordForWord(taken.earlier === undefined ? said : earlier!, right, language, first?.kind === "number")) return null;
  return { right, rest: next.slice(end).trim() };
}

/** One thing taken back, carried out; null when it takes understanding to do it. */
export function takeBack(text: string, cue: Cue, earlier: string | null, language: string): Taken | null {
  const left = text.slice(0, cue.from);
  const right = text.slice(cue.to, cue.until);
  const own = cue.opens && /[\p{L}\p{N}]/u.test(left);
  /* What the correction is about: the sentence before it on its own line, or the end of the line before. */
  const whole = own ? text.slice(0, cue.from + 1) : cue.opens ? earlier : left;
  if (!whole) return null;
  const at = lastSentence(whole);
  const [kept, sentence] = [whole.slice(0, at), whole.slice(at)];
  /* "Was she seen on 3 May? No, on 5 May.": an answer. */
  if (cue.opens && isWeak(cue.kind) && ASKED.test(sentence)) return null;
  const cut = firstSentence(right);
  const [said, rest] = [right.slice(0, cut), right.slice(cut)];
  if (cue.kind !== "erase" && cue.kind !== "restart" && otherEnd(sentence, said.trimStart())) return null;
  const day = (): Taken | null => {
    const now = redated(sentence, said, language, cue.kind);
    return now === null ? null : { ...back(/[.!?。！？]\s*$/u.test(now) ? now : now + stop), dated: true };
  };
  const back = (now: string): Taken => (cue.opens && !own ? { earlier: `${kept}${now}`.trim(), text: upper(rest.trim()) } : { text: `${kept}${now}${rest}`.trim() });

  if (cue.kind === "erase") return cue.opens && !own ? { earlier: kept.trim(), text: upper(right.trim()) } : { text: `${kept}${upper(right)}`.trim() };
  if (!/[\p{L}\p{N}]/u.test(said)) return null;
  if (cue.kind === "restart") {
    const now = anew(sentence, said, language);
    return now === null ? null : back(now);
  }
  /* The sentence before keeps its own full stop; one broken off takes the one that came. */
  const stop = cue.opens ? "" : (/[.!?。！？]\s*$/u.exec(said)?.[0] ?? "");
  const placed = contrasted(sentence, said, language);
  if (placed !== null) return back(placed + stop);
  const swapped = cue.kind === "bare" ? null : inItsPlace(sentence, said, language);
  if (swapped !== null) return back(swapped + (cue.opens ? "" : stop));
  if (cue.opens) {
    const put = putInto(sentence, said, language, isWeak(cue.kind));
    if (put !== null) return back(put);
    /* Said again as a whole sentence. */
    const terms = [...evidenceTerms(sentence)];
    return cue.kind === "fix" && terms.length > 1 && sourceShare(terms, [said]) >= 0.6 ? back(upper(said)) : day();
  }
  const from = takesOver(left, right, language, cue.kind);
  const put = from < 0 && cue.kind !== "bare" ? putInto(sentence, said, language, isWeak(cue.kind)) : null;
  if (put !== null) return back(put + stop);
  const start = from < 0 && cue.kind !== "bare" ? takesUp(left, right, language, cue.kind) : from;
  /* "Not the left, actually the right": that is what was meant, not a slip. */
  if (start < 0) return cue.kind === "bare" ? null : day();
  if (negated(left.slice(0, start), language)) return null;
  return { text: left.slice(0, start).trim() ? left.slice(0, start) + right : upper(right) };
}
