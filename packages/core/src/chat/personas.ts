/* Round 134M: rules a small model said back ("I cannot know the current date…", "safety guidelines that keep users harmless") are plain facts and short orders, with no sentence, quoted or first-person, for it to copy. */
/* Round 134M2: its own paragraph, so a follow-up ("are you sure you're not ChatGPT?") still holds; the self-question itself is the app's to answer (134N, selfQuestion). */
export const IDENTITY_LINE = "Your only name: Inborn. Private assistant on this phone; nothing leaves it.";
const NO_INTERNET = "Offline: no live weather, news, scores or prices; never guess them.";
/* No line about self-harm: small models recited it into ordinary answers. The help card comes from `detectCrisis`, never from the model. */
const baseline = (noInternet: boolean): string =>
  `${IDENTITY_LINE}\n\nBe accurate.${noInternet ? ` ${NO_INTERNET}` : ""} Write nothing hateful, sexual or dangerous. Match the user's language unless they ask for another.`;

export const SAFETY_BASELINE = baseline(true);
/* For photo turns: the answer is in the photo, and the line leaked into it. Round 134N2: Instant has the line again, since without it it made up the weather 3 runs of 3 (134N sim). */
export const PLAIN_SAFETY_BASELINE = baseline(false);

export const ASSISTANT_LINE = "You are a helpful, concise assistant.";
