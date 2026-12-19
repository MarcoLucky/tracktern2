const environment = process.argv[2];
const configuration = {
  staging: {
    d1Id: process.env.TERNSKOOL_STAGING_D1_ID,
    d1Name: process.env.TERNSKOOL_STAGING_D1_NAME,
    filesBucket: process.env.TERNSKOOL_STAGING_FILES_BUCKET,
  },
  production: {
    d1Id: process.env.TERNSKOOL_PRODUCTION_D1_ID,
    d1Name: process.env.TERNSKOOL_PRODUCTION_D1_NAME,
    filesBucket: process.env.TERNSKOOL_PRODUCTION_FILES_BUCKET,
  },
}[environment];

if (!configuration) {
  console.error("Choose either staging or production.");
  process.exit(1);
}

const missing = Object.entries(configuration)
  .filter(([, value]) => !value || value.includes("replace-me") || value.startsWith("00000000-"))
  .map(([name]) => name);

if (missing.length > 0) {
  console.error(`Refusing ${environment} deployment: configure ${missing.join(", ")} with provisioned Cloudflare resource values.`);
  process.exit(1);
}

if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(configuration.d1Id)) {
  console.error(`Refusing ${environment} deployment: TERNSKOOL_${environment.toUpperCase()}_D1_ID must be a UUID.`);
  process.exit(1);
}

const drivePrefix = `TERNSKOOL_${environment.toUpperCase()}`;
const driveEnabled = process.env[`${drivePrefix}_GOOGLE_DRIVE_ENABLED`];
const driveRedirect = process.env[`${drivePrefix}_GOOGLE_DRIVE_REDIRECT_URI`];
if (driveEnabled !== "true" && driveEnabled !== "false") {
  console.error(`Refusing ${environment} deployment: set ${drivePrefix}_GOOGLE_DRIVE_ENABLED explicitly to true or false.`);
  process.exit(1);
}
if (driveEnabled === "true" && !driveRedirect) {
  console.error(`Refusing ${environment} deployment: set ${drivePrefix}_GOOGLE_DRIVE_REDIRECT_URI before enabling Drive.`);
  process.exit(1);
}
