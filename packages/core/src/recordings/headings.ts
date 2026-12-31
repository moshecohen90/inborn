import { compiled } from "./compiled";
import { UNPLACED } from "./filing";
import type { Form } from "./forms";
import type { FormId, TranscriptLine } from "./types";

/** What speakers call a section when they say its name aloud. The first one is the title the page prints, and the only one a line may lose. */
type Names = Record<FormId, Record<string, string>>;

interface Tongue {
  names: Names;
  /** Said in front of a name: "next, the plan", "going back to her history". */
  lead: string;
  /** Said after it: "計画です". */
  tail?: string;
  /** After these a name is the first word of a sentence and opens nothing: "assessment by the physio". Null: only a pause makes it a heading. */
  goesOn: string | null;
  /** What the document itself is called, said before it begins; the page prints that name already. */
  own: string;
  /** How a letter begins: the words before the name, or for a tongue in no `TITLES` the whole greeting. */
  greets: string;
  /** Said to get going, and nothing to anyone else: "OK, let me see." The words of the first may only stand in front, since alone they can be an answer. */
  idles: [string, string];
  /** A lawyer's note about one of these begins with it: "appointment of 9 November with Mrs Lambert". */
  meets: string;
  /** How a lawyer says that this is the first note about something: "new matter, the return of a deposit". */
  fresh: string;
  /** Said when the dictation is over, to the device or to whoever types. */
  over: string;
  /** Something added to a section left behind: "one more thing on NAME". */
  adds: string;
  /** Names that begin an everyday sentence too, so they open a section only before a pause: "treatment failed twice". */
  loose?: string;
  /** Whole sentences that open a section by saying what is in it: "the plan is to increase losartan". */
  states: Record<string, string>;
  /** In front of a name and a comma these begin a sentence: "her instructions, not in writing, were to wait". */
  small?: string;
  /** Names of people, who do things in a sentence: "the client, Mrs Harris, did not sign". */
  who: string;
  /** Names that say how sure it is or how long ago, so they are printed even when they stand alone: "Provisional diagnosis." */
  tells: string;
}

const TONGUES: Record<string, Tongue> = {
  en: {
    own: "(?:right|okay|ok|so)?[\\s,]*(?:this is |it's |start(?: of)?(?: the)? |begin(?: the)? |new |dictate |dictating )?(?:an? |the |my )?(?:new )?(?:(?:attendance|file|case|client|visit|clinic|clinical|consultation|progress|soap|telephone|phone|call|referral|meeting|interview) )+(?:note|notes|letter|memo|memorandum|update|call|report|record)|(?:this is |it's |start(?: of)?(?: the)? |new )?(?:an? |the |my )?(?:new )?(?:quick |short |little |tidy )?(?:notes?|reminder)(?: to (?:self|myself))?",
    greets: "dear|hello|hi|good (?:morning|afternoon|evening)",
    idles: ["right|so|well|now|good|yes", "ok(?:ay)?|all ?right|let(?:'s| me) (?:see|think|start|begin)|one moment|just a (?:moment|second)|(?:start(?:ing)?|begin(?:ning)?)(?: (?:the |my )?(?:dictation|recording|note))?|testing"],
    meets: "attend(?:ance|ed|ing)|appointments?|meeting|met|conference|consultation|interview|spoke|(?:call|phone|telephone) (?:with|from)",
    fresh: "(?:this is |it's |it is )?(?:a )?(?:brand[- ]new|new) (?:matter|case(?! law)|file|client)",
    over: "(?:that's|that is|that will be|that'll be) (?:all|it|everything)(?: for (?:now|today))?|(?:this is the )?end of (?:the |this )?(?:dictation|note|letter|recording|memo)|end dictation|thank you(?: very much)?|(?:many )?thanks",
    adds: "(?:(?:just )?(?:one|a|another|two|some)(?: (?:more|last|final|other|further|quick|small))? (?:things?|points?|facts?|details?|notes?|additions?)(?: to add)?|(?:let me |i(?:'d| would) like to |i(?:'ll| will| have to| need to| want to| forgot to) )?add(?:ing)?(?: (?:something|one more thing|one thing|a detail|a note))?|(?:an )?adden(?:dum|da)|(?:an )?addition) (?:on|about|for|to|under|regarding) (?:the |her |his |their )?NAME",
    loose: "treatment|management|client|parties|history|results|findings|background|progress|observations|vitals?|advice|answer|request|question|tasks?|actions?|points?|details?|decisions?|subject|topic|notes?",
    states: { assessment: "(?:my |the )?(?:assessment|impression) is", plan: "(?:my |the |our )?plan (?:is|will be)", request: "(?:my |our |the )?(?:question|request) is", advice: "my advice (?:is|was)", instructions: "(?:the |her |his |their )?(?:client'?s )?instructions are", actions: "(?:the |our |my )?next steps? (?:is|are|will be)", next: "(?:the |our |my )?next steps? (?:is|are|will be)", followup: "(?:the |our |my )?(?:plan|next steps?|follow[- ]?up) (?:is|are|will be)", todo: "(?:the |our |my )?next steps? (?:is|are|will be)", questions: "(?:the |my )?open question is" },
    small: "(?:(?:and|so|okay|ok)[\\s,]+)*(?:the|her|his|their|my|our|under)",
    who: "client|parties|caller|attendees",
    tells: "provisional|working|past|previous",
    lead: "next|now|then|heading|title|section|under|and|okay|ok|so|the|her|his|their|my|new section|moving on to|on to|turning to|(?:going |coming |turning )?back to|returning to|as for|as to",
    goesOn: "of|by|from|in|at|on|for|was|were|is|are|had|has|have|and|or|that|which|with|a|b|c|one|two|\\d.*",
    names: {
      notes: {
        about: "about|(?:the )?(?:subject|topic)|what (?:this|it) is about",
        points: "(?:the )?main points?|(?:key )?points?|(?:the )?details",
        decided: "decided|decisions?|what (?:we|was|we've) (?:decided|agreed)|agreed",
        todo: "to[- ]?dos?|(?:to[- ]?do )?list|tasks?|actions?(?: points?| items?)?|(?:the |our |my )?next steps?|still to do",
        questions: "(?:open |my )?questions?|still open|(?:to )?find out",
      },
      attendance: {
        matter: "(?:the )?matter|client and matter|client|re|regarding|attend(?:ees|ing|ance)|parties",
        facts: "facts?|(?:the )?facts of the case|background|factual background|summary of (?:the )?facts",
        advice: "(?:legal |my )?advice(?: given)?",
        instructions: "(?:the )?(?:client'?s?'? )?instructions|client'?s decision",
        actions: "actions?(?: points?| items?)?|next steps?|to[- ]?dos?|follow[- ]?up|tasks?|what happens next",
      },
      client: { background: "background|introduction|the story so far", progress: "progress|updates?|developments?|where (?:things|we) stand|current (?:status|position)", next: "next steps?|what happens next|actions?|what we need from you" },
      visit: {
        subjective: "subjective|s|(?:past |previous )?(?:medical )?history|(?:history of )?(?:the )?presenting complaints?|(?:chief )?complaints?|reason for (?:the )?visit|hpc|hpi",
        objective: "objective|o|(?:on )?(?:physical |clinical )?exam(?:ination)?|findings|vitals?(?: signs)?|observations",
        assessment: "assessment|a|(?:clinical )?impression|(?:working |provisional )?diagnos[ie]s",
        plan: "(?:treatment |management )?plan|p|management|treatment",
      },
      referral: {
        reason: "reasons?(?: for (?:the )?referral)?|referral reason",
        history: "(?:medical )?history|(?:past |previous )(?:medical )?history|background|history of (?:the )?presenting complaint",
        findings: "findings|(?:on )?(?:physical |clinical )?exam(?:ination)?|results|investigations",
        request: "(?:my |our )?(?:request|question)s?|clinical question",
      },
      phone: { concern: "concerns?|reason(?: for (?:the )?call(?:ing)?)?|caller|problem|complaint", advice: "(?:my )?advice(?: given)?|answer(?: given)?", followup: "follow[- ]?up|next steps?|plan|what happens next" },
    },
  },
  de: {
    own: "(?:das ist |dies ist |neuer? |hier |diktat |beginn |es folgt )?(?:ein |eine |einen |der |die |das )?(?:aktenvermerk|aktennotiz|gesprächs(?:notiz|vermerk)|telefon(?:notiz|vermerk)|besprechungs(?:notiz|vermerk)|besuchsnotiz|verlaufs(?:notiz|eintrag)|karteieintrag|befundnotiz|arztbrief|überweisungs(?:brief|schreiben)|mandanten(?:brief|schreiben|information)|sachstands(?:bericht|mitteilung)|vermerk)|(?:das ist |neuer? |neues )?(?:ein |eine |der |die |das )?(?:kurze |kleine |neue |geordnete )?(?:notiz|merkzettel|gedankenstütze)",
    greets: "sehr geehrte[rs]?|liebe[rs]?|hallo|guten (?:tag|morgen|abend)",
    idles: ["also|so|gut|ja|na", "ok(?:ay)?|(?:einen |kleinen )?moment|mal sehen|(?:start|beginn|anfang)(?: (?:des |der )?(?:diktats?|aufnahme|notiz))?|diktat(?: (?:start|beginn|anfang))?|(?:ich fange an|los geht'?s)"],
    meets: "besprechung|termin|gespräch|telefonat|beratung|unterredung|treffen|mandantengespräch|erstgespräch",
    fresh: "(?:das ist |es ist )?(?:eine? )?neue[rs]? (?:mandat|mandant(?:in)?|sache|angelegenheit|fall|akte)",
    over: "das (?:war|wär|wäre|ist) (?:es|alles|dann alles)|das (?:war|wär)'s|ende (?:des |der )?(?:diktats?|notiz|aufnahme|briefe?s)|diktat ende|ende|fertig|(?:vielen |besten )?dank|danke(?: schön)?",
    adds: "(?:(?:noch )?(?:ein |eine |einen )?(?:kurze[rn]? |weitere[rn]? |letzte[rn]? )?(?:nachtrag|ergänzung|punkt|detail|sache)|noch (?:etwas|eins|was)|ich (?:ergänze|möchte|muss|will)(?: noch)?(?: etwas| eins| was| eine sache| einen punkt| ein detail)?|ergänzend) (?:zum|zur|zu den|zu der|zu dem|zu ihrer|zu seiner|zu) NAME(?: (?:ergänzen|nachtragen|hinzufügen))?",
    loose: "therapie|behandlung|beschwerden|befunde?|ergebnisse|verlauf|mandant(?:in)?|beteiligte|sache|frage|bitte|auftrag|antwort|auskunft|beratung|untersuchung|neues|thema|punkte|details|fragen|notizen?|aufgaben",
    states: { assessment: "(?:meine |die )?(?:beurteilung|einschätzung) (?:ist|lautet)", plan: "(?:der |mein |unser )?plan ist|(?:das )?(?:weitere )?(?:vorgehen|pro[cz]edere) ist", request: "(?:meine |unsere )(?:frage|bitte) (?:ist|wäre|lautet)", advice: "mein rat (?:ist|war)", actions: "(?:die |der )?nächsten? schritte? (?:ist|sind|wäre|wären)|das weitere vorgehen ist", next: "(?:die |der )?nächsten? schritte? (?:ist|sind|wäre|wären)|das weitere vorgehen ist", followup: "(?:die |der )?nächsten? schritte? (?:ist|sind|wäre|wären)|das weitere vorgehen ist", todo: "(?:die |der )?nächsten? schritte? (?:ist|sind|wäre|wären)", questions: "(?:die |meine )?offene frage ist" },
    small: "(?:(?:und|okay|gut)[\\s,]+)*(?:unter|der|die|das|den|ihre|ihrer|seine|seiner)",
    who: "mandant(?:in)?|beteiligte|anrufer(?:in)?",
    tells: "verdachts|arbeits|vorerkrankungen",
    lead: "überschrift|abschnitt|jetzt|nun|dann|weiter|noch|noch mal|nochmal|zurück|und|unter|zum|zur|zu|der|die|das|den|als nächstes|(?:jetzt |nun )?kommen wir|okay|gut|ihre|ihrer|seine|seiner",
    goesOn: "der|des|von|vom|zum|zur|zu|im|in|am|an|auf|aus|bei|beim|durch|für|gegen|mit|nach|und|oder|ist|sind|war|waren|wurde|wurden|hat|haben|b|\\d.*",
    names: {
      notes: {
        about: "worum es geht|worum geht'?s|(?:das )?thema|betreff",
        points: "(?:das )?wichtigste|(?:die )?(?:wichtigsten |wichtige )?punkte|(?:die )?(?:details|einzelheiten)",
        decided: "entschieden|(?:die )?entscheidung(?:en)?|beschlossen|(?:die )?beschlüsse|abgemacht",
        todo: "(?:noch )?zu (?:erledigen|tun)|(?:die |meine )?aufgaben|to[- ]?dos?|(?:die |der )?nächsten? schritte?",
        questions: "(?:offene |die |noch offene )?fragen?|(?:noch )?(?:offen|zu klären)|(?:was )?noch offen(?: ist)?",
      },
      attendance: {
        matter: "angelegenheit|(?:in )?sachen|mandant(?:in)?|mandat|sache|betreff|betrifft|beteiligte",
        facts: "sachverhalt|sachlage|tatsachen|hintergrund",
        advice: "beratung|rechtliche (?:beratung|einschätzung|würdigung)|(?:mein )?rat|(?:erteilte|meine) (?:beratung|auskunft)",
        instructions: "weisung(?:en)?(?: des mandanten| der mandantin)?|auftrag|aufträge|wunsch (?:des mandanten|der mandantin)|entscheidung (?:des mandanten|der mandantin)",
        actions: "(?:noch )?zu (?:veranlassen|erledigen)|(?:die )?nächsten? schritte?|weiteres vorgehen|aufgaben|to[- ]?dos?|wiedervorlage",
      },
      client: { background: "hintergrund|einleitung|ausgangslage|vorgeschichte", progress: "(?:aktueller |bisheriger )?(?:sach)?stand|stand der (?:dinge|sache)|fortschritt|neues|neuigkeiten", next: "(?:die )?nächsten? schritte?|weiteres vorgehen|wie es weitergeht" },
      visit: {
        subjective: "anamnese|subjektiv|vorgeschichte|beschwerden|vorstellungsgrund|aktuelle beschwerden",
        objective: "(?:klinischer |körperlicher )?befunde?|objektiv|(?:körperliche |klinische )?untersuchung(?:sbefunde?)?|vitalwerte|vitalzeichen",
        assessment: "beurteilung|(?:verdachts|arbeits)?diagnosen?|einschätzung|bewertung",
        plan: "pro[cz]edere|plan|therapie(?:plan)?|behandlung(?:splan)?|weiteres vorgehen|maßnahmen",
      },
      referral: {
        reason: "(?:überweisungs|vorstellungs)grund|grund (?:der|für die) (?:überweisung|vorstellung)|anlass",
        history: "vorgeschichte|anamnese|verlauf|vorerkrankungen",
        findings: "befunde?|(?:körperliche |klinische )?untersuchung(?:sbefunde?)?|ergebnisse",
        request: "(?:meine |unsere )?(?:fragestellung|frage|bitte)|auftrag",
      },
      phone: { concern: "anliegen|anlass|grund (?:des anrufs|für den anruf)|anrufgrund|anrufer(?:in)?|beschwerden", advice: "(?:erteilter |mein )?rat|(?:telefonische )?beratung|empfehlung(?:en)?|auskunft|antwort", followup: "weiteres vorgehen|(?:die )?nächsten? schritte?|wie es weitergeht|pro[cz]edere" },
    },
  },
  es: {
    own: "(?:esta es |esto es |es |nueva? )?(?:una? |la |el )?(?:nota (?:para el expediente|de expediente|de atención|de asistencia|de reunión|de evolución|de visita|de consulta|de llamada|telefónica)|(?:carta|informe|nota) (?:de (?:derivación|remisión|referencia|interconsulta|avance)|(?:al|para el|para la) cliente))|(?:es |nueva )?(?:una |la )?(?:nota|recordatorio)(?: (?:personal|rápida|nueva|ordenada))?",
    greets: "estimad[oa]s?|querid[oa]s?|hola|buen(?:os|as) (?:días|tardes|noches)",
    idles: ["bien|bueno|sí|pues|entonces", "ok(?:ey)?|vale|a ver|veamos|un (?:momento|segundo)|(?:inicio|comienzo|empiezo|empezamos|comenzamos)(?: (?:del |el |la |de la )?(?:dictado|grabación|nota))?"],
    meets: "reunión|cita|entrevista|consulta|asesoría|llamada (?:con|de)|atención|audiencia con",
    fresh: "(?:es )?(?:una? )?(?:(?:asunto|caso|expediente|cliente) nuevo|clienta nueva|nuev[oa] (?:asunto|caso|expediente|clienta?))",
    over: "eso es todo|es todo|nada más|listo|fin (?:del |de la )?(?:dictado|nota|grabación|carta)|(?:muchas )?gracias",
    adds: "(?:(?:un|una|otro|otra) (?:dato|detalle|cosa|punto|nota|apunte)(?: más)?|(?:quiero |voy a )?(?:añad(?:o|ir)|agreg(?:o|ar))(?: algo| un dato| una cosa| un detalle)?(?: más)?|algo más|me falt(?:ó|aba) (?:un dato|un detalle|una cosa|algo)) (?:sobre|a|al|de|del|en|para) (?:el |la |los |las |sus? )?NAME|me (?:falt(?:ó|aba)|olvidé) (?:de )?(?:un |una )?NAME",
    loose: "tratamiento|manejo|resultados|pruebas|evolución|cliente|partes|consulta|problema|respuesta|pregunta|constantes|historia|tareas|acciones|tema|puntos|detalles|dudas|pendientes|notas?",
    states: { assessment: "(?:mi |la )?(?:impresión|valoración|evaluación) es", plan: "(?:el |mi )?plan (?:es|será)", request: "mi (?:pregunta|petición) es", advice: "mi (?:consejo|recomendación) (?:es|fue)", actions: "(?:el |los )?(?:próximos?|siguientes?) pasos? (?:es|son|será|serán)", next: "(?:el |los )?(?:próximos?|siguientes?) pasos? (?:es|son|será|serán)", followup: "(?:el |los )?(?:próximos?|siguientes?) pasos? (?:es|son|será|serán)|el plan es", todo: "(?:el |los )?(?:próximos?|siguientes?) pasos? (?:es|son|será|serán)", questions: "(?:la |mi )?duda es" },
    small: "(?:(?:y|bien|vale)[\\s,]+)*(?:el|la|los|las|sus?)",
    who: "cliente|partes",
    tells: "antecedentes",
    lead: "título|apartado|sección|ahora|luego|después|siguiente|y|bien|vale|volviendo a|vuelvo a|pasamos a|pasemos a|paso a|en cuanto a|el|la|los|las|al|a|sus?",
    goesOn: "de|del|por|para|en|con|sin|que|y|o|es|son|fue|fueron|era|ha|han|b|\\d.*",
    names: {
      notes: {
        about: "(?:el )?(?:tema|asunto)|de qué (?:va|se trata)",
        points: "(?:los )?puntos (?:principales|importantes|clave)|(?:los )?puntos|(?:los )?detalles|lo (?:principal|importante)",
        decided: "decidido|(?:las |la )?decisi(?:ón|ones)|lo (?:decidido|acordado)|acordado|acuerdos",
        todo: "por hacer|(?:las )?tareas|(?:los )?pendientes|(?:el |los )?(?:próximos?|siguientes?) pasos?|qué hay que hacer",
        questions: "(?:las )?(?:dudas|preguntas)(?: (?:pendientes|abiertas))?|(?:queda )?por (?:saber|aclarar)",
      },
      attendance: { matter: "asunto|cliente|partes|expediente", facts: "(?:los )?hechos|antecedentes?", advice: "asesoramiento|consejo(?: legal| jurídico)?|recomendaci(?:ón|ones)", instructions: "instrucciones(?: del cliente| de la clienta?)?|decisión (?:del cliente|de la cliente)|encargo", actions: "tareas|(?:los )?(?:próximos|siguientes) pasos|pendientes?|acciones|seguimiento" },
      client: { background: "antecedentes|contexto|introducción", progress: "avances?|novedades|estado actual|situación actual", next: "(?:los )?(?:próximos|siguientes) pasos|qué sigue" },
      visit: {
        subjective: "subjetivo|anamnesis|motivo de (?:la )?consulta|historia(?: clínica)?|antecedentes?",
        objective: "objetivo|(?:en el |al )?examen(?: físico)?|(?:a la )?exploración(?: física)?|hallazgos|(?:signos|constantes) vitales|constantes",
        assessment: "análisis|evaluación|valoración|(?:impresión )?diagnóstic[oa]s?|impresión|juicio clínico",
        plan: "plan(?: de tratamiento)?|tratamiento|conducta|manejo",
      },
      referral: { reason: "motivo(?: de (?:la )?(?:derivación|referencia|interconsulta))?", history: "antecedentes(?: personales| médicos)?|historia(?: clínica)?|evolución", findings: "hallazgos|(?:en el |al )?examen(?: físico)?|(?:a la )?exploración(?: física)?|resultados|pruebas", request: "solicitud|petición|(?:mi )?pregunta" },
      phone: { concern: "motivo(?: de (?:la )?(?:llamada|consulta))?|consulta|problema", advice: "consejo(?: dado)?|recomendaci(?:ón|ones)|indicaciones|respuesta", followup: "seguimiento|(?:los )?(?:próximos|siguientes) pasos|plan" },
    },
  },
  fr: {
    own: "(?:c'est |ceci est |voici |nouvelle? )?(?:une? |la |le )?(?:notes? (?:au dossier|de dossier|pour le dossier|d'entretien|de rendez-vous|de consultation|de visite|d'appel|téléphonique)|compte[- ]rendu (?:d'entretien|de rendez-vous|de consultation|de visite|d'appel|téléphonique)|(?:lettre|courrier) (?:d'adressage|au confrère|au client|à la cliente)|point d'(?:avancement|étape)(?: au client| à la cliente)?)|(?:c'est |nouvelle )?(?:une |la |un )?(?:petite |nouvelle )?(?:note(?: (?:personnelle|rapide|au propre))?|pense-bête)",
    greets: "ch(?:er|ère)s?|bonjour|bonsoir|madame(?=[\\s,]*(?:$|monsieur|,$))|monsieur(?=[\\s,]*(?:$|madame|,$))|docteur(?=\\s*,?\\s*$)|(?:madame|monsieur|docteur|maître)(?=[^,]*,\\s*$)",
    idles: ["bon|bien|alors|oui|donc", "ok(?:ay)?|d'accord|voyons|un (?:instant|moment)|(?:début|je commence|on commence)(?: (?:de )?(?:la )?(?:dictée|note))?|allons-y|on y va"],
    meets: "rendez-vous|entretien|réunion|consultation|entrevue|appel (?:de|avec)|rencontre",
    fresh: "(?:c'est )?(?:une? )?nouve(?:au|lle) (?:dossier|affaire|cliente?)",
    over: "c'est tout|ce sera tout|(?:c'est )?(?:terminé|fini)|voilà|fin (?:de (?:la |l')?)?(?:dictée|note|enregistrement|lettre)|merci(?: beaucoup)?",
    adds: "(?:(?:j['’]ajoute|je rajoute|encore|il manque)(?: encore| aussi)?(?: une?(?: petite?| autre)? (?:détail|point|élément|précision|chose|mot))?|une?(?: petite?| autre| dernier| dernière)? (?:détail|point|élément|précision|chose|mot)(?: de plus| à ajouter)?) (?:sur|à|au|aux|pour|concernant) (?:les |la |le |l['’]|ses |son |sa )?NAME|(?:du )?côté NAME",
    loose: "traitement|résultats|bilan|évolution|cliente?|parties|dossier|affaire|demande|question|problème|appelante?|réponse|histoire|actions|tâches|sujet|points?|détails|questions|notes?",
    states: { assessment: "(?:mon |l['’])(?:impression|évaluation) est", plan: "(?:le |mon )?plan (?:est|sera)|la conduite à tenir est", request: "ma (?:question|demande) est", advice: "mon conseil (?:est|était)", actions: "(?:la |les )?prochaines? étapes? (?:est|sont|sera|seront)|la suite (?:est|sera)", next: "(?:la |les )?prochaines? étapes? (?:est|sont|sera|seront)|la suite (?:est|sera)", followup: "(?:la |les )?prochaines? étapes? (?:est|sont|sera|seront)|la suite (?:est|sera)", todo: "(?:la |les )?prochaines? étapes? (?:est|sont|sera|seront)", questions: "(?:la |ma )?question (?:ouverte )?est" },
    small: "(?:(?:et|bon|alors)[\\s,]+)*(?:le|la|les|l'|ses|son|sa)",
    who: "cliente?|parties|appelante?",
    tells: "hypothèse|antécédents?",
    lead: "titre|rubrique|section|maintenant|ensuite|puis|et|bon|alors|revenons|je reviens|retour|passons|sur|à|au|aux|le|la|les|l['’]|ses|son|sa|pour",
    goesOn: "de|du|des|d['’].*|par|pour|en|dans|avec|sans|que|qui|et|ou|est|sont|était|a|ont|au|aux|b|\\d.*",
    names: {
      notes: {
        about: "(?:le )?sujet|(?:l['’])?objet|de quoi il s['’]agit",
        points: "(?:les )?points (?:principaux|importants|clés)|(?:les )?points|(?:les )?détails|l['’]essentiel",
        decided: "décidé|(?:les |la )?décisions?|ce qui (?:est|a été) décidé|convenu",
        todo: "à faire|(?:les )?(?:tâches|actions)|(?:la |les )?prochaines? étapes?",
        questions: "(?:les )?questions?(?: (?:en suspens|ouvertes))?|(?:reste )?à (?:savoir|éclaircir|vérifier)",
      },
      attendance: { matter: "dossier|affaire|objet|client(?:e)?|parties", facts: "(?:les )?faits|exposé des faits|contexte", advice: "conseils?(?: donnés?)?|avis(?: juridique)?|analyse juridique", instructions: "instructions(?: du client| de la cliente)?|décision (?:du client|de la cliente)", actions: "(?:reste )?à faire|(?:les )?prochaines étapes|suites?(?: à donner)?|actions|tâches" },
      client: { background: "contexte|rappel(?: des faits)?|introduction", progress: "avancement|point (?:de la )?situation|état (?:du dossier|d['’]avancement)|nouveautés?", next: "(?:les )?prochaines étapes|la suite|suites?(?: à donner)?" },
      visit: {
        subjective: "plaintes?|anamnèse|subjectif|motif(?: de (?:la )?consultation)?|interrogatoire|antécédents?|histoire(?: de la maladie)?",
        objective: "(?:à l['’])?examen(?: clinique| physique)?|objectif|constatations|constantes|signes vitaux",
        assessment: "conclusion|diagnostics?|évaluation|appréciation|impression(?: clinique)?|hypothèse diagnostique",
        plan: "conduite à tenir|plan(?: de traitement| de soins)?|traitement|prise en charge",
      },
      referral: { reason: "motif(?: d['’](?:adressage|orientation)| de (?:la )?(?:consultation|demande))?", history: "antécédents?|histoire(?: de la maladie)?|anamnèse|évolution", findings: "constatations|(?:à l['’])?examen(?: clinique| physique)?|résultats|bilan", request: "(?:ma |notre )?(?:demande|question)" },
      phone: { concern: "motif(?: de (?:l['’])?appel)?|demande|problème|appelante?", advice: "conseils?(?: donnés?)?|réponse(?: donnée)?|avis", followup: "suivi|suites?(?: à donner)?|(?:les )?prochaines étapes|la suite|conduite à tenir" },
    },
  },
  pt: {
    own: "(?:esta é |isto é |é |nova? )?(?:uma? |a |o )?(?:(?:ficha|nota|registro) de (?:atendimento|reunião|evolução|consulta|visita|ligação|telefonema)|nota telefônica|(?:carta|guia) de (?:encaminhamento|referência)|(?:relatório|atualização|carta|nota) (?:ao|à|para o|para a) cliente)|(?:é |nova )?(?:uma |a |um )?(?:nota|anotação|lembrete)(?: (?:pessoal|rápid[ao]|nov[ao]|organizada))?",
    greets: "prezad[oa]s?|car[oa]s?|querid[oa]s?|olá|oi|bo[am] (?:dia|tarde|noite)",
    idles: ["bom|bem|certo|sim|então", "ok(?:ay)?|vamos lá|vejamos|deixa eu ver|um (?:momento|instante)|(?:início|começo|começando|iniciando)(?: (?:do |da |o |a )?(?:ditado|gravação|nota))?"],
    meets: "atendimento|reunião|consulta|entrevista|conversa|ligação (?:com|de)|encontro",
    fresh: "(?:é )?(?:uma? )?(?:(?:caso|assunto|processo) novo|cliente nov[oa]|nov[oa] (?:caso|assunto|processo|causa|cliente))",
    over: "(?:é|era) (?:só )?isso|isso é tudo|é tudo|só isso|pode (?:encerrar|parar)|fim (?:do |da )?(?:ditado|nota|gravação|carta)|(?:muito )?obrigad[oa]",
    adds: "(?:(?:mais )?(?:uma?|outr[oa]) (?:detalhe|dado|ponto|coisa|informação|observação)(?: a mais| a acrescentar)?|(?:quero |vou )?(?:acrescent(?:o|ar|ando)|complement(?:o|ar|ando)|adicion(?:o|ar))(?: algo| (?:mais )?um detalhe| (?:mais )?uma coisa)?|faltou (?:um detalhe|uma coisa|um dado)) (?:sobre|ao?|à|aos|às|n[oa]s?|d[oa]s?) (?:os? |as? )?NAME",
    loose: "tratamento|exames?|resultados|evolução|cliente|partes|caso|processo|queixas?|problema|dúvida|pergunta|resposta|história|tarefas|ações|assunto|pontos?|detalhes|dúvidas|pendências|notas?",
    states: { assessment: "(?:minha |a )?(?:impressão|avaliação) é", plan: "(?:o |meu |nosso )?plano é|a conduta (?:é|será)", request: "(?:minha |a )pergunta é|meu pedido é", advice: "minha orientação (?:é|foi)", actions: "(?:o |os )?próximos? passos? (?:é|são|será|serão)", next: "(?:o |os )?próximos? passos? (?:é|são|será|serão)", followup: "(?:o |os )?próximos? passos? (?:é|são|será|serão)", todo: "(?:o |os )?próximos? passos? (?:é|são|será|serão)", questions: "(?:a |minha )?dúvida é" },
    small: "(?:(?:e|bom|certo)[\\s,]+)*(?:o|a|os|as|seus?|suas?)",
    who: "cliente|partes",
    tells: "hipótese|antecedentes",
    lead: "título|seção|secção|agora|depois|em seguida|e|bom|certo|voltando|passando|para|quanto|o|a|os|as|ao|à|aos|às|seus?|suas?",
    goesOn: "de|do|da|dos|das|por|para|em|no|na|com|sem|que|e|ou|é|são|foi|foram|era|tem|b|\\d.*",
    names: {
      notes: {
        about: "(?:o )?(?:assunto|tema)|do que se trata|sobre o quê",
        points: "(?:os )?pontos (?:principais|importantes)|(?:os )?pontos|(?:os )?detalhes|o (?:principal|importante)",
        decided: "decidido|(?:as |a )?decis(?:ão|ões)|(?:o que foi )?(?:decidido|combinado)",
        todo: "a fazer|(?:as )?tarefas|(?:as )?pendências|(?:o |os )?próximos? passos?|o que fazer|para fazer",
        questions: "(?:as )?(?:dúvidas|perguntas)(?: (?:em aberto|pendentes))?|em aberto|(?:falta )?(?:saber|esclarecer)",
      },
      attendance: { matter: "assunto|cliente|partes|caso|processo", facts: "(?:os )?fatos|factos|histórico", advice: "orientaç(?:ão|ões)(?: dadas?| jurídicas?)?|conselho|aconselhamento", instructions: "instruções(?: d[oa] cliente)?|decisão d[oa] cliente", actions: "providências|(?:os )?próximos passos|pendências|tarefas|ações" },
      client: { background: "contexto|introdução|histórico|antecedentes", progress: "andamento|novidades|situação atual|atualização", next: "(?:os )?próximos passos|o que vem a seguir" },
      visit: {
        subjective: "subjetivo|anamnese|queixas?(?: principal)?|história(?: clínica)?|motivo da consulta|antecedentes",
        objective: "objetivo|(?:ao |no )?exame(?: físico| clínico)?|achados|sinais vitais",
        assessment: "avaliação|(?:hipótese )?diagnóstic[oa]s?|impressão(?: diagnóstica| clínica)?|análise",
        plan: "plano(?: terapêutico| de tratamento)?|conduta|tratamento",
      },
      referral: { reason: "motivo(?: do encaminhamento)?", history: "histórico|história(?: clínica)?|antecedentes|evolução", findings: "achados|(?:ao |no )?exame(?: físico| clínico)?|exames|resultados", request: "solicitação|pedido|(?:minha )?pergunta" },
      phone: { concern: "motivo(?: da (?:ligação|chamada))?|queixa|problema|dúvida", advice: "orientaç(?:ão|ões)(?: dadas?)?|conselho|resposta", followup: "acompanhamento|(?:os )?próximos passos|seguimento|plano|conduta" },
    },
  },
  ja: {
    own: "(?:これは|新規の?)?(?:(?:法律)?相談(?:記録|メモ)|面談(?:記録|メモ)|打ち?合わ?せ(?:記録|メモ)|(?:診療|診察|外来)(?:記録|メモ)|カルテ|紹介状(?:の下書き)?|診療情報提供書|電話(?:記録|メモ)|(?:依頼者|依頼人)への(?:ご)?報告|経過報告)(?:です|になります|となります|を始めます|の口述です)?|(?:これは|新しい|新規の?)?(?:整理)?(?:メモ|覚え書き)(?:です|を始めます)?",
    greets: "\\D{0,16}(?:お世話になっております|お世話になります|こんにちは|拝啓)",
    idles: ["はい|じゃあ|では|それでは|さて", "ok|オーケー|えっと|ええと|了解(?:です)?|ちょっと待って(?:ください)?|(?:(?:口述|録音|記録)を?)?(?:開始|始めます|始めましょう|スタート)(?:します|です)?"],
    meets: "面談|相談|打ち?合わ?せ|来所|電話(?:で|にて)|会議",
    fresh: "(?:これは)?(?:新しい|新規の?)(?:案件|事件|ご?相談|ご?依頼)",
    over: "以上(?:です|になります|となります)?|(?:これで)?終わり(?:です|ます)?|ありがとうございま(?:す|した)",
    adds: "NAME(?:に|について|の)も?、?(?:もう)?(?:[1１一]つ|ひとつ|[1１一]点|少し)?(?:だけ)?、?(?:追加|補足|追記)(?:です|(?:いた)?します|があります|させてください)?",
    states: { assessment: "(?:評価|見立て|アセスメント)は", plan: "(?:計画|プラン|(?:今後の|治療)?方針)は", request: "お願いしたいことは", advice: "こちらの(?:助言|アドバイス)は", actions: "(?:今後の|次の)対応は", next: "(?:今後の(?:対応|流れ|予定)|次のステップ)は", followup: "(?:今後の|次の)対応は", todo: "(?:今後の|次の)対応は", questions: "分からないのは" },
    who: "依頼者|当事者|相談者",
    tells: "既往歴",
    lead: "見出し|項目|次は|次に|次|では|それでは|続いて|続きまして|続けて|最後に|まず|戻って",
    tail: "です|になります|は|について|に移ります|に戻ります|としては?|ですが",
    goesOn: null,
    names: {
      notes: {
        about: "用件|件名|テーマ|(?:何の|なんの)(?:話|件)か",
        points: "要点|ポイント|主な(?:点|内容)|詳細|内容",
        decided: "決まったこと|決定(?:事項)?|決めたこと",
        todo: "やること|(?:やる|する)べきこと|タスク|to ?do|次(?:にやること|のステップ)",
        questions: "未確認(?:のこと|事項)?|(?:分からない|わからない)こと|疑問(?:点)?|質問|確認(?:すること|事項)",
      },
      attendance: { matter: "案件|件名|依頼者|当事者|相談者", facts: "事実関係|事実|事案の概要|経緯", advice: "助言|(?:こちらの)?アドバイス|法的助言|説明した内容", instructions: "依頼者の指示|指示|依頼者の(?:意向|希望)|(?:ご)?意向", actions: "対応事項|対応|今後の対応|やること|次の対応|宿題|タスク" },
      client: { background: "経緯|背景|これまでの経緯", progress: "進捗|進捗状況|現在の状況|現状|ご報告", next: "今後の対応|今後の流れ|今後の予定|今後について|次のステップ|お願い(?:事項)?" },
      visit: { subjective: "主観的情報|主観|主訴|問診|現病歴|既往歴|病歴|訴え|サブジェクティブ", objective: "客観的情報|客観|(?:身体|診察|検査)?所見|診察|バイタル(?:サイン)?|オブジェクティブ", assessment: "評価|診断|アセスメント|見立て", plan: "計画|プラン|治療(?:方針|計画)?|方針|今後の方針" },
      referral: { reason: "紹介理由|紹介目的|(?:ご)?紹介の理由", history: "経過|既往歴|病歴|現病歴|これまでの経過", findings: "所見|(?:身体|診察|検査)所見|検査結果|診察", request: "依頼事項|(?:ご)?依頼(?:内容)?|お願い" },
      phone: { concern: "相談内容|(?:電話の)?用件|相談|主訴", advice: "伝えた助言|助言|(?:こちらの)?アドバイス|(?:お)?伝えした(?:内容|こと)|回答", followup: "今後の対応|次の対応|フォロー(?:アップ)?|今後の予定" },
    },
  },
  ko: {
    own: "(?:이것은 |새 )?(?:(?:법률 ?)?상담 ?(?:기록|일지|메모)|면담 ?(?:기록|메모)|진료 ?(?:기록|노트|메모)|(?:진료 ?)?의뢰서(?: ?초안)?|(?:전화|통화) ?(?:기록|메모)|의뢰인 ?(?:보고|안내)|경과 ?(?:보고|기록))(?:입니다|이에요|예요|시작합니다|을 시작합니다|를 시작합니다)?|(?:이것은 |새 ?)?(?:정리 ?)?메모(?:입니다|이에요|예요|시작합니다|를 시작합니다)?",
    greets: "\\D{0,16}(?:안녕하세요|안녕하십니까)(?:[\\s,.]*\\D{0,12}(?:님|씨|여러분|귀하))?",
    idles: ["네|예|자|그럼|좋습니다", "ok|오케이|잠시만요?|잠깐만요?|어디 보자|(?:(?:구술|녹음|받아쓰기)(?:을|를)? ?)?시작(?:합니다|할게요|하겠습니다)?"],
    meets: "상담|면담|회의|미팅|방문|통화",
    fresh: "(?:이건 |이것은 )?(?:새(?:로운)?|신규) ?(?:사건|의뢰|상담|건)",
    over: "이상(?:입니다)?|(?:(?:통화|메모|녹음|구술|기록)(?:는|은)? ?)?(?:여기까지|끝)(?:입니다|이에요|예요)?|감사합니다|고맙습니다",
    adds: "NAME(?:에|에 대해|에 대해서|에 관해)? ?(?:하나|한 ?가지|조금)?(?:만)? ?(?:더 )?(?:추가|덧붙|보충)(?:합니다|하겠습니다|할게요|입니다|이에요|임|함|이겠습니다|일게요|드립니다|드리겠습니다)?",
    loose: "처방|증상|경과|질문|문의|답변|조언|소견|진찰|의뢰인|당사자|사실|경위|배경|지시|조치|주제|요점|결정|메모",
    states: { assessment: "(?:평가|판단)(?:은|는)", plan: "(?:치료 ?)?계획은", request: "부탁 ?(?:드릴|드리고 싶은) (?:점|것)은", advice: "(?:제 |드린 )조언은", actions: "(?:다음 단계|할 ?일)(?:은|는)", next: "(?:다음 단계|향후 (?:계획|일정|절차))(?:은|는)", followup: "(?:다음 단계|향후 계획|추후 계획)(?:은|는)", todo: "(?:다음 단계|할 ?일)(?:은|는)", questions: "(?:아직 )?모르는 ?(?:것|점)은" },
    who: "의뢰인|당사자",
    tells: "과거력",
    lead: "제목|항목|다음은|다음으로|다음|이제|그럼|그리고|이어서|마지막으로|먼저|다시",
    tail: "입니다|이고요|은|는|요|으로 넘어가겠습니다|로 넘어가겠습니다",
    goesOn: "및|결과|후|전|때|시|중|\\d.*",
    names: {
      notes: {
        about: "주제|(?:무슨|어떤) ?(?:내용|얘기|이야기)(?:인지)?|제목",
        points: "요점|핵심|주요 ?(?:내용|사항)|세부 ?(?:내용|사항)|내용",
        decided: "결정(?:한 ?것|된 ?것|사항)?|정한 ?것|합의(?:한 ?것|사항)?",
        todo: "할 ?일|해야 ?할 ?(?:일|것)|다음 ?단계",
        questions: "확인할 ?(?:것|점|사항)|(?:남은 ?)?(?:질문|의문점)|모르는 ?것|미정",
      },
      attendance: { matter: "사건|의뢰인|당사자|건명", facts: "사실 ?관계|사실|경위", advice: "조언|법률 조언|자문|조언 내용", instructions: "의뢰인(?:의)? 지시(?: ?사항)?|의뢰인(?:의)? (?:의사|요청)(?: ?사항)?|지시 ?사항|지시", actions: "할 ?일|조치 ?사항|후속 조치|다음 단계|조치" },
      client: { background: "배경|경위", progress: "진행 ?상황|경과|현재 상황|현황", next: "다음 단계|향후 (?:계획|일정|절차)|앞으로의? (?:계획|일정|절차)" },
      visit: { subjective: "주관적 (?:정보|호소)|주관|주 ?호소|문진|병력|증상", objective: "객관적 (?:소견|정보)|객관|(?:진찰|검사|신체) ?(?:소견|검진)|소견|진찰|활력 ?징후", assessment: "평가|진단|판단|어세스먼트", plan: "계획|치료 ?(?:계획|방침)?|플랜|처방" },
      referral: { reason: "의뢰 ?사유|의뢰 이유", history: "병력|과거력|경과|현병력", findings: "소견|(?:진찰|검사) ?소견|검사 결과|진찰", request: "요청 ?사항|부탁 ?(?:사항|말씀)?|의뢰 ?사항|질문" },
      phone: { concern: "문의 ?내용|용건|전화 사유|문의|증상", advice: "안내한 내용|안내 ?(?:사항|내용)?|조언|답변", followup: "후속 조치|다음 단계|향후 계획|추후 계획|팔로업" },
    },
  },
  zh: {
    own: "(?:這是|这是|以下是|新的?)?(?:一份|一封)?(?:(?:法律)?(?:諮詢|咨询|會談|会谈|面談|面谈|案件|檔案|档案)|(?:門診|门诊|看診|看诊|就診|就诊|病歷|病历)|電話|电话)(?:紀錄|記錄|记录|筆記|笔记|備忘)|(?:這是|这是)?(?:一封)?(?:轉診|转诊)(?:信|單|单)(?:草稿)?|(?:當事人|当事人|客戶|客户)(?:進度|进度)?(?:報告|报告|說明|说明)|(?:這是|这是|以下是|新的?)?(?:一份|一則|一则)?(?:整理)?(?:筆記|笔记|備忘(?:錄)?|备忘(?:录)?)",
    greets: "\\D{0,16}(?:您好|你好|早安|午安)",
    idles: ["好|嗯|那|那麼|那么|對|对", "ok|好的|等一下|稍等|我看看|(?:(?:口述|錄音|录音|記錄|记录))?(?:開始|开始)(?:了|吧)?"],
    meets: "會談|会谈|諮詢|咨询|面談|面谈|會議|会议|來電|来电|通話|通话|會面|会面",
    fresh: "(?:這是|这是)?(?:一?[個件个])?新的?(?:案件|案子|個案|个案|委[託托])",
    over: "以上(?:就是全部|是全部)?|(?:就|先)?(?:這些|这些|這樣|这样)(?:了|吧)?|(?:記錄|記录|记录|口述|錄音|录音)?(?:結束|結束了|完畢|完毕|结束)|謝謝|谢谢",
    adds: "NAME(?:的?部分|方面|[這这][邊边])?我?(?:再|[還还]?要|[還还]有)?(?:[補补]充|追加|加)(?:一[點点下項项]|一件事|一[個个])?",
    states: { assessment: "(?:我的)?(?:評估|评估|[診诊][斷断])[是為为]", plan: "(?:治[療疗])?(?:計[畫劃]|计划)是", request: "想[請请]教的是", advice: "我的建[議议]是", actions: "下一步是", next: "下一步是", followup: "下一步是", todo: "下一步是", questions: "還不(?:知道|確定)的是|还不(?:知道|确定)的是" },
    who: "當事人|当事人|客戶|客户",
    tells: "過去病|过去病|既往",
    lead: "[標标][題题]|接下[來来][是的]?|再[來来]是?|然[後后]是?|下一[個个](?:是|部分)?|[現现]在|回到|最[後后]是?|首先是?|其次是?",
    tail: "如下|部分|的部分|方面",
    goesOn: null,
    names: {
      notes: {
        about: "主題|主题|關於什麼|关于什么|事由",
        points: "重點|重点|要點|要点|主要內容|主要内容|細節|细节",
        decided: "已決定|已决定|決定(?:事項)?|决定(?:事项)?|說好的|说好的",
        todo: "待辦(?:事項)?|待办(?:事项)?|要做的(?:事)?|下一步",
        questions: "待確認|待确认|(?:還有)?(?:疑問|疑问|問題|问题)|(?:還|还)不(?:確定|确定|知道)的",
      },
      attendance: { matter: "案件|案由|當事人|当事人|客戶|客户", facts: "事實|事实|案情|事實經過|事实经过|背景", advice: "建議|建议|法律意見|法律意见|法律建議|法律建议", instructions: "(?:當事人|当事人|客戶|客户)?的?指示|(?:當事人|当事人|客戶|客户)?的?(?:決定|决定|意願|意愿)", actions: "待辦事項|待办事项|待辦|待办|後續|后续|後續步驟|后续步骤|下一步" },
      client: { background: "背景|前情", progress: "進度|进度|進展|进展|目前(?:狀況|情况|狀況|进展|進展)", next: "(?:後續|后续)(?:步驟|步骤|安排|事項|事项)?|下一步|接下來的(?:步驟|安排)" },
      visit: { subjective: "主觀資料|主观资料|主[觀观]|主[訴诉]|病史|現病史|现病史|過去病[史時]|过去病[史时]|既往史", objective: "客觀資料|客观资料|客[觀观]|(?:理學|理学|身體|身体)?檢查(?:結果|所見)?|(?:身体|体格)?检查(?:结果|所见)?|生命[徵征]象", assessment: "評估|评估|[診诊][斷断]|印象", plan: "計[畫劃]|计划|處置|处置|治療(?:計[畫劃])?|治疗(?:计划)?" },
      referral: { reason: "[轉转][診诊](?:原因|理由)", history: "病史|過去病[史時]|过去病[史时]|病程", findings: "(?:檢查|检查)(?:結果|结果|所見|所见)?|(?:理學|理学|身體|身体)檢查", request: "請求事項|请求事项|[轉转][診诊]目的|(?:想)?請教|请教|(?:請求|请求|懇請)協助|希望協助" },
      phone: { concern: "(?:[來来][電电])(?:事由|原因)|問題|问题|主[訴诉]", advice: "(?:提供的)?建[議议]|(?:給的|给的)建[議议]|回[覆复答]", followup: "[後后][續续](?:追[蹤踪]|安排|處理|处理)?|追[蹤踪]|下一步" },
    },
  },
};

const tongueOf = (language: string | null): [string, Tongue | undefined] => {
  const code = (language ?? "").toLowerCase().split("-")[0]!;
  return [code, TONGUES[code]];
};

/* Inside a word a point, a comma or a hyphen is none: ".5 mg", "O-negative". */
const PAUSE = "(?:[:;。：；，、…–—]|[.,-](?=[\\s.,\\p{Lo}-]|$))";

const straight = (s: string) => s.replace(/[’‘]/g, "'");

/* What a greeting is made of besides names: "Dear Mr Pellan of Pellan and Sons,", "Cher confrère,". */
const TITLES: Record<string, RegExp> = {
  en: /^(?:of|and|or|the|&|mr|mrs|ms|miss|dr|doctor|prof|professor|sirs?|madam|colleagues?|all|team|everyone|both)$/iu,
  de: /^(?:von|vom|zu|und|frau|herr|herren|damen|dr|doktor|prof|professor|kolleg(?:e|in|en|innen)|alle|zusammen|team)$/iu,
  es: /^(?:de|del|la|las|los|y|e|señor(?:a|es|as|ita)?|don|doña|dr|dra|doctor(?:a|es|as)?|colegas?|compañer[oa]s?|licenciad[oa]|sr|sra|equipo|todos)$/iu,
  fr: /^(?:de|du|des|la|le|et|madame|monsieur|mesdames|messieurs|mme|dr|docteur|professeur|maître|ch(?:er|ère)s?|confrères?|consœurs?|consoeurs?|collègues?|amie?s?|client|cliente|tous|toutes)$/iu,
  pt: /^(?:de|da|do|das|dos|e|ou|senhor(?:a|es|as)?|dona|dom|dr|dra|doutor(?:a|es|as)?|colegas?|clientes?|sr|sra|prof|professora?|equipe|todos)$/iu,
};
/* "Oi, Rafael, tudo bem?" */
const COURTESY: Record<string, string> = {
  en: "(?:i )?hope (?:you are|you're|all is) (?:well|keeping well)|how are (?:you|things)",
  de: "wie geht(?:'s| es (?:ihnen|dir|euch))|ich hoffe,? es geht (?:ihnen|dir|euch) gut",
  es: "(?:¿ ?)?(?:cómo|como) (?:está[sn]?|va(?: todo)?)|(?:¿ ?)?(?:qué|que) tal|espero que (?:esté[sn]?|se encuentre) bien",
  fr: "comment (?:allez-vous|vas-tu|ça va)|ça va|j'espère que vous allez bien",
  pt: "tudo (?:bem|bom)(?: com (?:você|o senhor|a senhora))?|como (?:vai|está)|espero que (?:esteja|esteja tudo) bem",
};
/** The longest name a greeting may carry. */
const NAME_CHARS = 48;

/** "That's all, thank you." */
export function isSignOff(text: string, language: string | null): boolean {
  const [, tongue] = tongueOf(language);
  return !!tongue && compiled(`^\\s*(?:(?:${tongue.lead}|${tongue.idles.join("|")})[\\s,.，、。]+)*(?:(?:${tongue.over})[\\s.,!。，、！]*)+$`, "iu").test(straight(text));
}

const alone = (text: string, words: string) => compiled(`^\\s*(?:${words})[\\s.:,!?。：，、！？…]*$`, "iu").test(straight(text));

/** "Attendance note." */
export function isOwnName(text: string, language: string | null): boolean {
  const [, tongue] = tongueOf(language);
  return !!tongue && alone(text, tongue.own);
}

/** "Dear Mr Pellan,", and never "Hello Mrs Carter, stop warfarin today.": nothing but names may follow. */
export function isGreeting(text: string, language: string | null): boolean {
  const [code, tongue] = tongueOf(language);
  if (!tongue) return false;
  const titles = TITLES[code];
  if (!titles) return alone(text, tongue.greets);
  const said = straight(text).trim();
  const begins = compiled(`^(?:${tongue.greets})(?![\\p{L}])[\\s,]*`, "iu").exec(said);
  if (!begins) return false;
  const name = said.slice(begins[0].length).replace(compiled(`[\\s,.]+(?:${COURTESY[code]})(?=[\\s.:,!?]*$)`, "iu"), "").replace(/[\s.:,!?]+$/u, "");
  if (name.length > NAME_CHARS || /[^\p{L}\p{M}\s.'&-]/u.test(name)) return false;
  return name.split(/\s+/).every((w) => !w || ((/^(?:[dlo]')?\p{Lu}/iu.test(w) && w !== w.toLowerCase()) || titles.test(w.replace(/\.$/, ""))) && (!w.endsWith(".") || w.length < 6));
}

/** "OK, let me see.": said, and nothing a reader would miss. A lone "No." is an answer. */
export function isIdle(text: string, language: string | null): boolean {
  if (!/[\p{L}\p{N}]/u.test(text) || isSignOff(text, language)) return true;
  const [, tongue] = tongueOf(language);
  return !!tongue && alone(text, `(?:(?:${tongue.idles.join("|")})[\\s,.、，。]+)*(?:${tongue.idles[1]})`);
}

/** "Attendance on Helen Carter at our office, 9 November." */
export function namesMeeting(text: string, language: string | null): boolean {
  const [code, tongue] = tongueOf(language);
  return !!tongue && compiled(TITLES[code] ? `(?<![\\p{L}])(?:${tongue.meets})(?![\\p{L}])` : tongue.meets, "iu").test(straight(text));
}

/** "New matter, the return of a tenancy deposit." */
export function namesNewMatter(text: string, language: string | null): boolean {
  const [code, tongue] = tongueOf(language);
  return !!tongue && compiled(`^(?:${tongue.fresh})${TITLES[code] ? "(?![\\p{L}])" : ""}`, "iu").test(straight(text).trim());
}

interface Finder {
  section: string;
  title: RegExp;
  /** The name and a pause, or the name alone; caught are the words in front, the name, its ending and the pause. */
  named: RegExp;
  /** The name and then the sentence, without a pause. */
  run: RegExp | null;
  adds: RegExp;
  states: RegExp | null;
}
const made = new Map<string, Finder[]>();

/* The first of the names, up to the "|" that no bracket holds. */
const TITLE = /^(?:[^()|]|\((?:[^()]|\([^()]*\))*\))+/u;

const SPACED = new Set(["en", "de", "es", "fr", "pt"]);
/* 評価高血圧症: only a word written in kanji or katakana can follow a Japanese name directly, and never one that makes a longer word of it. */
const JA_RUN = "(?=[\\p{Script=Han}\\p{Script=Katakana}])(?!書|的|名|表|通|中|点|額|外|上|内|結|日|者|性|用|料|時|後|前)";

/* 평가 오른쪽 발목 염좌: a Korean name with no particle, unless the next word makes one term of the two (평가 결과). */
const KO_RUN = "\\s+(?!결과|기준|변경|대로|내용|사항|목적|방법|항목|자료|기간|중|후|전|및|등|때|시\\s|상\\s)(?=[가-힣])";

function opens(code: string, { goesOn, loose }: Tongue, name: string): RegExp | null {
  if (code === "ko") return new RegExp(`^\\s*(${name})${KO_RUN}`, "iu");
  if (code === "ja") return new RegExp(`^\\s*(${name})${JA_RUN}`, "iu");
  if (goesOn === null) return null;
  /* "A routine check in two weeks" is no assessment: a single letter needs its pause. */
  return new RegExp(`^\\s*(?!\\p{L}\\s|(?:${loose ?? "\\d"})\\s)(${name})\\s+(?!(?:${goesOn})(?![\\p{L}]))(?=\\p{L})`, "iu");
}

function findersOf(form: Form, language: string | null): Finder[] {
  const [code, tongue] = tongueOf(language);
  if (!tongue) return [];
  const key = `${code} ${form.id}`;
  const known = made.get(key);
  if (known) return known;
  const start = `^[\\s"'„“«「(]*((?:(?:${tongue.lead})[\\s,，、。.:]*${tongue.goesOn === null || code === "ko" ? "" : "(?<![\\p{L}])"})*)`;
  const finders = form.sections.map(({ id }): Finder => {
    const names = tongue.names[form.id][id]!;
    const name = `(?:${names})`;
    return {
      section: id,
      title: new RegExp(`^(?:${TITLE.exec(names)![0]})$`, "iu"),
      named: new RegExp(`${start}(${name})(${tongue.tail ?? ""})?\\s*(?:(${PAUSE}+)\\s*|(?=[.,]\\d)|$)`, "iu"),
      run: opens(code, tongue, name),
      adds: new RegExp(`${start}(?:${tongue.adds.replaceAll("NAME", `(${name})`)})(?:\\s*(?:${PAUSE}+\\s*|(?=[.,]\\d)|$)${tongue.goesOn === null || code === "ko" ? "" : `|\\s+(?!(?:${tongue.goesOn})(?![\\p{L}]))`})`, "iu"),
      states: tongue.states[id] ? new RegExp(`^\\s*(?:${tongue.states[id]})${SPACED.has(code) ? "(?![\\p{L}])" : ""}`, "iu") : null,
    };
  });
  made.set(key, finders);
  return finders;
}

export interface Heading {
  section: string;
  /** What the page prints of the line; empty when the line is only the name. */
  rest: string;
  /** Only a name, but one that says more than the title the page prints. */
  telling?: true;
  /** Announced as something added: it holds for one remark. */
  added?: true;
}

const upper = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

const is = (words: string, name: string) => compiled(`^(?:${words})$`, "iu").test(name.trim());

/* "The plan is": what comes after the comma belongs to the same sentence. */
const TOPIC = /^(?:は|について|ですが|としては?|은|는)$/u;

/** What a line says once the title the page prints anyway is left out. Any other name is a word of the speaker's. */
const without = (title: RegExp, name: string, text: string, said: number) => (title.test(name.trim()) ? upper(text.slice(said).trim()) : text);

/** The section a line opens with its name and a pause. */
function nameAt({ section, title, named }: Finder, tongue: Tongue, text: string): Heading | null {
  const at = named.exec(straight(text));
  if (!at) return null;
  const [said, led = "", name = "", tail = "", pause = ""] = at;
  const next = text.slice(said.length).trim();
  if (!next) return { section, rest: "", ...(!title.test(name.trim()) && compiled(tongue.tells, "iu").test(name) && { telling: true as const }) };
  /* "S: headache", and neither "P: 88" nor "S. aureus". */
  if (/^[a-z]$/iu.test(name)) {
    if (pause.startsWith(":")) return /^\d/.test(next) ? null : { section, rest: upper(next) };
    return /^[.–—-]/.test(pause) && /^\p{Lu}/u.test(next) ? { section, rest: text } : null;
  }
  const comma = /^[^:：.。]/u.test(pause);
  const sentence = comma && !!tongue.small && is(tongue.small, led);
  if (comma && is(tongue.who, name)) return null;
  if (sentence && !title.test(name.trim())) return null;
  return { section, rest: sentence || (comma && TOPIC.test(tail)) ? text : without(title, name, text, said.length) };
}

/** The section a sentence names at its start: "Plan.", "Assessment: a sprain.", "Going back to her history, …". */
export function headingOf(text: string, form: Form, language: string | null): Heading | null {
  const [, tongue] = tongueOf(language);
  if (!tongue) return null;
  for (const f of findersOf(form, language)) {
    const named = nameAt(f, tongue, text);
    if (named) return named;
  }
  for (const f of findersOf(form, language)) {
    const at = f.adds.exec(straight(text));
    if (!at) continue;
    const rest = upper(text.slice(at[0].length).trim());
    const name = at.slice(2).find(Boolean) ?? "";
    return { section: f.section, rest: rest && !f.title.test(name.trim()) && compiled(tongue.tells, "iu").test(name) ? text : rest, added: true };
  }
  return null;
}

export interface Headed {
  /** The section of a line: what its heading says, or where the speaker most likely still is. */
  under: Map<number, string>;
  /** Lines that are only a name, printed by the document itself. */
  names: Set<number>;
  /** The first line that says something after each name. */
  first: Set<number>;
  /** What such a line says without the title the page prints. */
  rest: Map<number, string>;
  /** Lines no heading settles, each with the sections it can belong to: the next one was never named, or the speaker had gone back for a remark. */
  open: Map<number, ReadonlySet<string>>;
  /** The speaker named the sections one by one, all of them or all but one. */
  whole: boolean;
}

/** The sections a speaker names while dictating, and what was said under each. */
export function headed(form: Form, lines: readonly TranscriptLine[], language: string | null): Headed {
  const out: Headed = { under: new Map(), names: new Set(), first: new Set(), rest: new Map(), open: new Map(), whole: false };
  const order = form.sections.map((s) => s.id);
  const said = new Set<string>();
  /** What the speaker has dealt with: a section named, and the first one, which nobody needs to name. */
  const begun = new Set<string>();
  const follow: { no: number; now: string | null; back: string[] }[] = [];
  const always = namesThem(form, lines, language);
  let now: string | null = null;
  /** An earlier section come back to, for one remark. */
  let aside: string | null = null;
  let fresh = false;
  let back: string[] = [];
  for (const line of lines) {
    const named: Heading | null = headingOf(line.text, form, language) ?? (now === null && !always ? null : goesOver(form, line.text, now === null ? -1 : order.indexOf(now), said, language));
    if (named) {
      aside = named.added || (begun.has(named.section) && named.section !== now) ? named.section : null;
      if (!aside) {
        now = named.section;
        said.add(now);
        begun.add(now);
        back = [];
      }
      fresh = true;
      if (!named.rest) {
        if (!named.telling) out.names.add(line.no);
        out.under.set(line.no, named.section);
        continue;
      }
      if (named.rest !== line.text) out.rest.set(line.no, named.rest);
    }
    const at = aside ?? now;
    if (fresh && at) {
      out.under.set(line.no, at);
      out.first.add(line.no);
    } else {
      follow.push({ no: line.no, now, back });
      if (now === null) begun.add(order[0]!);
    }
    fresh = false;
    if (aside) back = [...back, aside];
    aside = null;
  }
  if (!said.size) return out;
  let settled = said.size;
  for (const { no, now, back } of follow) {
    const from = now === null ? 0 : order.indexOf(now);
    const next = order.findIndex((id, i) => i > from && said.has(id));
    const unnamed = order.slice(from + 1, next < 0 ? undefined : next).filter((id) => !said.has(id));
    /* Whoever starts with "Plan: …" names one thing, not the order of the document: what follows can belong anywhere. */
    const skipped = begun.has(order[0]!) ? [] : [...order.slice(0, from).filter((id) => !said.has(id)), UNPLACED];
    const may = new Set([order[from]!, ...skipped, ...unnamed, ...back]);
    out.under.set(no, order[from]!);
    if (may.size > 1) out.open.set(no, may);
    else if (now === null && !said.has(order[0]!)) {
      said.add(order[0]!);
      settled++;
    }
  }
  out.whole = settled >= Math.max(2, order.length - 1) && out.first.size >= Math.max(2, order.length - 2);
  return out;
}

/** Two sections named in their order without a pause ("Assessment high blood pressure", "Plan increase lisinopril") are a habit, one is a sentence. */
function namesThem(form: Form, lines: readonly TranscriptLine[], language: string | null): boolean {
  const runs = findersOf(form, language).flatMap((f) => (f.run ? [f.run] : []));
  let from = 0;
  let found = 0;
  for (const line of lines) {
    const i = runs.findIndex((run, at) => at >= from && run.test(straight(line.text)));
    if (i < 0) continue;
    from = i + 1;
    if (++found === 2) return true;
  }
  return false;
}

/** Without a pause ("Plan increase lisinopril", "The plan is to increase it") only a later section, not named yet, of somebody who names them. */
function goesOver(form: Form, text: string, from: number, said: ReadonlySet<string>, language: string | null): Heading | null {
  for (const [i, f] of findersOf(form, language).entries()) {
    if (i <= from || said.has(f.section)) continue;
    const run = f.run?.exec(straight(text));
    if (run) return { section: f.section, rest: without(f.title, run[1]!, text, run[0].length) };
    if (f.states?.test(straight(text))) return { section: f.section, rest: text };
  }
  return null;
}
