const { withAppBuildGradle } = require("expo/config-plugins");

const MARK = "// plugins/withoutBillingLog.js";

/** Play Billing brings a logging library that posts to Google whenever the app has a network; Billing works without it (its logger is off when the class is missing). */
module.exports = (config) =>
  withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes(MARK))
      config.modResults.contents += `
${MARK}
configurations.configureEach { exclude group: "com.google.android.datatransport" }
`;
    return config;
  });
