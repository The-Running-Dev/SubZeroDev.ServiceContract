const gh = "https://github.com";

export const site = {
    name: "service-contract", title: "Service Contract", group: "Developer Tools",
    card: "The agreed data shapes between SubZeroDev products that run as separate processes.",
    headline: "One Agreement Between Separate Programs",
    source: `${gh}/The-Running-Dev/SubZeroDev.ServiceContract`,
    intro: "Service Contract holds the data shapes that SubZeroDev products use to talk to each other when they run as separate processes. It depends on nothing, and its schemas are generated from the source of truth rather than written by hand.",
    status: "Work in progress. Not published to npm. No licence is stated.",
    picture: (h) => h.flow(["Game engine types", "Build step", "Generated schemas", "Programs that read them"], "The schemas are a build output. A test fails when a committed copy differs from the build."),
    overview: (h) => [
      h.part("What It Covers", [
        "The Game Engine session surface: 14 session operations, also exposed as 14 MCP tools.",
        "The content contract: campaign and manifest files written in Adventures.Content and fetched by Adventures.",
      ]),
      h.part("Its Rules", [
        "Contracts are projected from their source of truth, never authored alongside it.",
        "MCP is a projection, not the substrate.",
        "JSON over HTTP is the first wire, with schemas published at version-pathed URLs.",
        "Semantic versioning, so a 2.0 schema cannot overwrite a pinned 1.0 reference.",
      ]),
    ].join(""),
    docs: (h) => [
      h.head("Check a Campaign File"),
      h.p("The two content schemas are committed as standalone files, so an editor can validate a campaign or manifest without installing anything. Point $schema at the raw file, pinned to a commit:"),
      h.code(`{
  "$schema": "https://raw.githubusercontent.com/The-Running-Dev/SubZeroDev.ServiceContract/<commit>/schemas/content-contract/v2/campaign.json"
}`, "They are JSON Schema draft 2020-12. With ajv, use the ajv/dist/2020 entry point."),
      h.table([["campaign.json", "schemas/content-contract/v2/campaign.json"], ["manifest.json", "schemas/content-contract/v2/manifest.json"]]),
      h.head("The Session Tools"),
      h.table([
        ["Play", "list_campaigns, start_game, continue_game, choose, preview_action"],
        ["Read", "get_scene, get_state, get_strings"],
        ["Saves", "save_game, load_game, list_saves, delete_save"],
        ["Sessions", "branch_session, delete_session"],
      ]),
      h.head("Not There Yet"),
      h.p("There is no npm package to install. The contracts.subzerodev.dev addresses inside the schemas are identifiers and do not resolve, so use the files in the repository."),
    ].join(""),
  };
