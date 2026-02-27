#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');
const crypto = require('crypto');

// Colors
const cyan = '\x1b[36m';
const green = '\x1b[32m';
const yellow = '\x1b[33m';
const dim = '\x1b[2m';
const reset = '\x1b[0m';

// Get version from package.json
const pkg = require('../package.json');

// Parse args
const args = process.argv.slice(2);
const hasGlobal = args.includes('--global') || args.includes('-g');
const hasLocal = args.includes('--local') || args.includes('-l');
const hasOpencode = args.includes('--opencode');
const hasClaude = args.includes('--claude');
const hasGemini = args.includes('--gemini');
const hasCodex = args.includes('--codex');
const hasCline = args.includes('--cline');
const hasBoth = args.includes('--both'); // Legacy flag, keeps working
const hasAll = args.includes('--all');
const hasUninstall = args.includes('--uninstall') || args.includes('-u');

// Runtime selection - can be set by flags or interactive prompt
let selectedRuntimes = [];
if (hasAll) {
  selectedRuntimes = ['claude', 'opencode', 'gemini', 'codex', 'cline'];
} else if (hasBoth) {
  selectedRuntimes = ['claude', 'opencode'];
} else {
  if (hasOpencode) selectedRuntimes.push('opencode');
  if (hasClaude) selectedRuntimes.push('claude');
  if (hasGemini) selectedRuntimes.push('gemini');
  if (hasCodex) selectedRuntimes.push('codex');
  if (hasCline) selectedRuntimes.push('cline');
}

// Helper to get directory name for a runtime (used for local/project installs)
function getDirName(runtime) {
  if (runtime === 'opencode') return '.opencode';
  if (runtime === 'gemini') return '.gemini';
  if (runtime === 'codex') return '.codex';
  if (runtime === 'cline') return '.clinerules';
  return '.claude';
}

/**
 * Get the config directory path relative to home directory for a runtime
 * Used for templating hooks that use path.join(homeDir, '<configDir>', ...)
 * @param {string} runtime - 'claude', 'opencode', 'gemini', or 'codex'
 * @param {boolean} isGlobal - Whether this is a global install
 */
function getConfigDirFromHome(runtime, isGlobal) {
  if (!isGlobal) {
    // Local installs use the same dir name pattern
    return `'${getDirName(runtime)}'`;
  }
  // Global installs - OpenCode uses XDG path structure
  if (runtime === 'opencode') {
    // OpenCode: ~/.config/opencode -> '.config', 'opencode'
    // Return as comma-separated for path.join() replacement
    return "'.config', 'opencode'";
  }
  if (runtime === 'gemini') return "'.gemini'";
  if (runtime === 'codex') return "'.codex'";
  return "'.claude'";
}

/**
 * Get the global config directory for OpenCode
 * OpenCode follows XDG Base Directory spec and uses ~/.config/opencode/
 * Priority: OPENCODE_CONFIG_DIR > dirname(OPENCODE_CONFIG) > XDG_CONFIG_HOME/opencode > ~/.config/opencode
 */
function getOpencodeGlobalDir() {
  // 1. Explicit OPENCODE_CONFIG_DIR env var
  if (process.env.OPENCODE_CONFIG_DIR) {
    return expandTilde(process.env.OPENCODE_CONFIG_DIR);
  }
  
  // 2. OPENCODE_CONFIG env var (use its directory)
  if (process.env.OPENCODE_CONFIG) {
    return path.dirname(expandTilde(process.env.OPENCODE_CONFIG));
  }
  
  // 3. XDG_CONFIG_HOME/opencode
  if (process.env.XDG_CONFIG_HOME) {
    return path.join(expandTilde(process.env.XDG_CONFIG_HOME), 'opencode');
  }
  
  // 4. Default: ~/.config/opencode (XDG default)
  return path.join(os.homedir(), '.config', 'opencode');
}

/**
 * Get the global config directory for a runtime
 * @param {string} runtime - 'claude', 'opencode', 'gemini', or 'codex'
 * @param {string|null} explicitDir - Explicit directory from --config-dir flag
 */
function getGlobalDir(runtime, explicitDir = null) {
  if (runtime === 'opencode') {
    // For OpenCode, --config-dir overrides env vars
    if (explicitDir) {
      return expandTilde(explicitDir);
    }
    return getOpencodeGlobalDir();
  }
  
  if (runtime === 'gemini') {
    // Gemini: --config-dir > GEMINI_CONFIG_DIR > ~/.gemini
    if (explicitDir) {
      return expandTilde(explicitDir);
    }
    if (process.env.GEMINI_CONFIG_DIR) {
      return expandTilde(process.env.GEMINI_CONFIG_DIR);
    }
    return path.join(os.homedir(), '.gemini');
  }

  if (runtime === 'codex') {
    // Codex: --config-dir > CODEX_HOME > ~/.codex
    if (explicitDir) {
      return expandTilde(explicitDir);
    }
    if (process.env.CODEX_HOME) {
      return expandTilde(process.env.CODEX_HOME);
    }
    return path.join(os.homedir(), '.codex');
  }

  if (runtime === 'cline') {
    // Cline: --config-dir > ~/Documents/Cline (global workflows parent)
    if (explicitDir) {
      return expandTilde(explicitDir);
    }
    return path.join(os.homedir(), 'Documents', 'Cline');
  }

  // Claude Code: --config-dir > CLAUDE_CONFIG_DIR > ~/.claude
  if (explicitDir) {
    return expandTilde(explicitDir);
  }
  if (process.env.CLAUDE_CONFIG_DIR) {
    return expandTilde(process.env.CLAUDE_CONFIG_DIR);
  }
  return path.join(os.homedir(), '.claude');
}

const banner = '\n' +
  cyan + '   ██████╗ ███████╗██████╗\n' +
  '  ██╔════╝ ██╔════╝██╔══██╗\n' +
  '  ██║  ███╗███████╗██║  ██║\n' +
  '  ██║   ██║╚════██║██║  ██║\n' +
  '  ╚██████╔╝███████║██████╔╝\n' +
  '   ╚═════╝ ╚══════╝╚═════╝' + reset + '\n' +
  '\n' +
  '  Get Shit Done ' + dim + 'v' + pkg.version + reset + '\n' +
  '  A meta-prompting, context engineering and spec-driven\n' +
  '  development system for Claude Code, OpenCode, Gemini, Codex, and Cline by TÂCHES.\n';

// Parse --config-dir argument
function parseConfigDirArg() {
  const configDirIndex = args.findIndex(arg => arg === '--config-dir' || arg === '-c');
  if (configDirIndex !== -1) {
    const nextArg = args[configDirIndex + 1];
    // Error if --config-dir is provided without a value or next arg is another flag
    if (!nextArg || nextArg.startsWith('-')) {
      console.error(`  ${yellow}--config-dir requires a path argument${reset}`);
      process.exit(1);
    }
    return nextArg;
  }
  // Also handle --config-dir=value format
  const configDirArg = args.find(arg => arg.startsWith('--config-dir=') || arg.startsWith('-c='));
  if (configDirArg) {
    const value = configDirArg.split('=')[1];
    if (!value) {
      console.error(`  ${yellow}--config-dir requires a non-empty path${reset}`);
      process.exit(1);
    }
    return value;
  }
  return null;
}
const explicitConfigDir = parseConfigDirArg();
const hasHelp = args.includes('--help') || args.includes('-h');
const forceStatusline = args.includes('--force-statusline');

console.log(banner);

// Show help if requested
if (hasHelp) {
  console.log(`  ${yellow}Usage:${reset} npx get-shit-done-cc [options]\n\n  ${yellow}Options:${reset}\n    ${cyan}-g, --global${reset}              Install globally (to config directory)\n    ${cyan}-l, --local${reset}               Install locally (to current directory)\n    ${cyan}--claude${reset}                  Install for Claude Code only\n    ${cyan}--opencode${reset}                Install for OpenCode only\n    ${cyan}--gemini${reset}                  Install for Gemini only\n    ${cyan}--codex${reset}                   Install for Codex only\n    ${cyan}--cline${reset}                   Install for Cline only\n    ${cyan}--all${reset}                     Install for all runtimes\n    ${cyan}-u, --uninstall${reset}           Uninstall GSD (remove all GSD files)\n    ${cyan}-c, --config-dir <path>${reset}   Specify custom config directory\n    ${cyan}-h, --help${reset}                Show this help message\n    ${cyan}--force-statusline${reset}        Replace existing statusline config\n\n  ${yellow}Examples:${reset}\n    ${dim}# Interactive install (prompts for runtime and location)${reset}\n    npx get-shit-done-cc\n\n    ${dim}# Install for Claude Code globally${reset}\n    npx get-shit-done-cc --claude --global\n\n    ${dim}# Install for Gemini globally${reset}\n    npx get-shit-done-cc --gemini --global\n\n    ${dim}# Install for Codex globally${reset}\n    npx get-shit-done-cc --codex --global\n\n    ${dim}# Install for Cline globally${reset}\n    npx get-shit-done-cc --cline --global\n\n    ${dim}# Install for all runtimes globally${reset}\n    npx get-shit-done-cc --all --global\n\n    ${dim}# Install to custom config directory${reset}\n    npx get-shit-done-cc --codex --global --config-dir ~/.codex-work\n\n    ${dim}# Install to current project only${reset}\n    npx get-shit-done-cc --claude --local\n\n    ${dim}# Uninstall GSD from Codex globally${reset}\n    npx get-shit-done-cc --codex --global --uninstall\n\n    ${dim}# Uninstall GSD from Cline globally${reset}\n    npx get-shit-done-cc --cline --global --uninstall\n\n  ${yellow}Notes:${reset}\n    The --config-dir option is useful when you have multiple configurations.\n    It takes priority over CLAUDE_CONFIG_DIR / GEMINI_CONFIG_DIR / CODEX_HOME environment variables.\n`);
  process.exit(0);
}

/**
 * Expand ~ to home directory (shell doesn't expand in env vars passed to node)
 */
function expandTilde(filePath) {
  if (filePath && filePath.startsWith('~/')) {
    return path.join(os.homedir(), filePath.slice(2));
  }
  return filePath;
}

/**
 * Build a hook command path using forward slashes for cross-platform compatibility.
 * On Windows, $HOME is not expanded by cmd.exe/PowerShell, so we use the actual path.
 */
function buildHookCommand(configDir, hookName) {
  // Use forward slashes for Node.js compatibility on all platforms
  const hooksPath = configDir.replace(/\\/g, '/') + '/hooks/' + hookName;
  return `node "${hooksPath}"`;
}

/**
 * Read and parse settings.json, returning empty object if it doesn't exist
 */
function readSettings(settingsPath) {
  if (fs.existsSync(settingsPath)) {
    try {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch (e) {
      return {};
    }
  }
  return {};
}

/**
 * Write settings.json with proper formatting
 */
function writeSettings(settingsPath, settings) {
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
}

// Cache for attribution settings (populated once per runtime during install)
const attributionCache = new Map();

/**
 * Get commit attribution setting for a runtime
 * @param {string} runtime - 'claude', 'opencode', 'gemini', or 'codex'
 * @returns {null|undefined|string} null = remove, undefined = keep default, string = custom
 */
function getCommitAttribution(runtime) {
  // Return cached value if available
  if (attributionCache.has(runtime)) {
    return attributionCache.get(runtime);
  }

  let result;

  if (runtime === 'opencode') {
    const config = readSettings(path.join(getGlobalDir('opencode', null), 'opencode.json'));
    result = config.disable_ai_attribution === true ? null : undefined;
  } else if (runtime === 'gemini') {
    // Gemini: check gemini settings.json for attribution config
    const settings = readSettings(path.join(getGlobalDir('gemini', explicitConfigDir), 'settings.json'));
    if (!settings.attribution || settings.attribution.commit === undefined) {
      result = undefined;
    } else if (settings.attribution.commit === '') {
      result = null;
    } else {
      result = settings.attribution.commit;
    }
  } else if (runtime === 'claude') {
    // Claude Code
    const settings = readSettings(path.join(getGlobalDir('claude', explicitConfigDir), 'settings.json'));
    if (!settings.attribution || settings.attribution.commit === undefined) {
      result = undefined;
    } else if (settings.attribution.commit === '') {
      result = null;
    } else {
      result = settings.attribution.commit;
    }
  } else {
    // Codex currently has no attribution setting equivalent
    result = undefined;
  }

  // Cache and return
  attributionCache.set(runtime, result);
  return result;
}

/**
 * Process Co-Authored-By lines based on attribution setting
 * @param {string} content - File content to process
 * @param {null|undefined|string} attribution - null=remove, undefined=keep, string=replace
 * @returns {string} Processed content
 */
function processAttribution(content, attribution) {
  if (attribution === null) {
    // Remove Co-Authored-By lines and the preceding blank line
    return content.replace(/(\r?\n){2}Co-Authored-By:.*$/gim, '');
  }
  if (attribution === undefined) {
    return content;
  }
  // Replace with custom attribution (escape $ to prevent backreference injection)
  const safeAttribution = attribution.replace(/\$/g, '$$$$');
  return content.replace(/Co-Authored-By:.*$/gim, `Co-Authored-By: ${safeAttribution}`);
}

/**
 * Convert Claude Code frontmatter to opencode format
 * - Converts 'allowed-tools:' array to 'permission:' object
 * @param {string} content - Markdown file content with YAML frontmatter
 * @returns {string} - Content with converted frontmatter
 */
// Color name to hex mapping for opencode compatibility
const colorNameToHex = {
  cyan: '#00FFFF',
  red: '#FF0000',
  green: '#00FF00',
  blue: '#0000FF',
  yellow: '#FFFF00',
  magenta: '#FF00FF',
  orange: '#FFA500',
  purple: '#800080',
  pink: '#FFC0CB',
  white: '#FFFFFF',
  black: '#000000',
  gray: '#808080',
  grey: '#808080',
};

// Tool name mapping from Claude Code to OpenCode
// OpenCode uses lowercase tool names; special mappings for renamed tools
const claudeToOpencodeTools = {
  AskUserQuestion: 'question',
  SlashCommand: 'skill',
  TodoWrite: 'todowrite',
  WebFetch: 'webfetch',
  WebSearch: 'websearch',  // Plugin/MCP - keep for compatibility
};

// Tool name mapping from Claude Code to Gemini CLI
// Gemini CLI uses snake_case built-in tool names
const claudeToGeminiTools = {
  Read: 'read_file',
  Write: 'write_file',
  Edit: 'replace',
  Bash: 'run_shell_command',
  Glob: 'glob',
  Grep: 'search_file_content',
  WebSearch: 'google_web_search',
  WebFetch: 'web_fetch',
  TodoWrite: 'write_todos',
  AskUserQuestion: 'ask_user',
};

/**
 * Convert a Claude Code tool name to OpenCode format
 * - Applies special mappings (AskUserQuestion -> question, etc.)
 * - Converts to lowercase (except MCP tools which keep their format)
 */
function convertToolName(claudeTool) {
  // Check for special mapping first
  if (claudeToOpencodeTools[claudeTool]) {
    return claudeToOpencodeTools[claudeTool];
  }
  // MCP tools (mcp__*) keep their format
  if (claudeTool.startsWith('mcp__')) {
    return claudeTool;
  }
  // Default: convert to lowercase
  return claudeTool.toLowerCase();
}

/**
 * Convert a Claude Code tool name to Gemini CLI format
 * - Applies Claude→Gemini mapping (Read→read_file, Bash→run_shell_command, etc.)
 * - Filters out MCP tools (mcp__*) — they are auto-discovered at runtime in Gemini
 * - Filters out Task — agents are auto-registered as tools in Gemini
 * @returns {string|null} Gemini tool name, or null if tool should be excluded
 */
function convertGeminiToolName(claudeTool) {
  // MCP tools: exclude — auto-discovered from mcpServers config at runtime
  if (claudeTool.startsWith('mcp__')) {
    return null;
  }
  // Task: exclude — agents are auto-registered as callable tools
  if (claudeTool === 'Task') {
    return null;
  }
  // Check for explicit mapping
  if (claudeToGeminiTools[claudeTool]) {
    return claudeToGeminiTools[claudeTool];
  }
  // Default: lowercase
  return claudeTool.toLowerCase();
}

function toSingleLine(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function yamlQuote(value) {
  return JSON.stringify(value);
}

function extractFrontmatterAndBody(content) {
  if (!content.startsWith('---')) {
    return { frontmatter: null, body: content };
  }

  const endIndex = content.indexOf('---', 3);
  if (endIndex === -1) {
    return { frontmatter: null, body: content };
  }

  return {
    frontmatter: content.substring(3, endIndex).trim(),
    body: content.substring(endIndex + 3),
  };
}

function extractFrontmatterField(frontmatter, fieldName) {
  const regex = new RegExp(`^${fieldName}:\\s*(.+)$`, 'm');
  const match = frontmatter.match(regex);
  if (!match) return null;
  return match[1].trim().replace(/^['"]|['"]$/g, '');
}

function convertSlashCommandsToCodexSkillMentions(content) {
  let converted = content.replace(/\/gsd:([a-z0-9-]+)/gi, (_, commandName) => {
    return `$gsd-${String(commandName).toLowerCase()}`;
  });
  converted = converted.replace(/\/gsd-help\b/g, '$gsd-help');
  return converted;
}

function convertClaudeToCodexMarkdown(content) {
  let converted = convertSlashCommandsToCodexSkillMentions(content);
  converted = converted.replace(/\$ARGUMENTS\b/g, '{{GSD_ARGS}}');
  return converted;
}

function getCodexSkillAdapterHeader(skillName) {
  const invocation = `$${skillName}`;
  return `<codex_skill_adapter>
Codex skills-first mode:
- This skill is invoked by mentioning \`${invocation}\`.
- Treat all user text after \`${invocation}\` as \`{{GSD_ARGS}}\`.
- If no arguments are present, treat \`{{GSD_ARGS}}\` as empty.

Legacy orchestration compatibility:
- Any \`Task(...)\` pattern in referenced workflow docs is legacy syntax.
- Implement equivalent behavior with Codex collaboration tools: \`spawn_agent\`, \`wait\`, \`send_input\`, and \`close_agent\`.
- Treat legacy \`subagent_type\` names as role hints in the spawned message.
</codex_skill_adapter>`;
}

function convertClaudeCommandToCodexSkill(content, skillName) {
  const converted = convertClaudeToCodexMarkdown(content);
  const { frontmatter, body } = extractFrontmatterAndBody(converted);
  let description = `Run GSD workflow ${skillName}.`;
  if (frontmatter) {
    const maybeDescription = extractFrontmatterField(frontmatter, 'description');
    if (maybeDescription) {
      description = maybeDescription;
    }
  }
  description = toSingleLine(description);
  const shortDescription = description.length > 180 ? `${description.slice(0, 177)}...` : description;
  const adapter = getCodexSkillAdapterHeader(skillName);

  return `---\nname: ${yamlQuote(skillName)}\ndescription: ${yamlQuote(description)}\nmetadata:\n  short-description: ${yamlQuote(shortDescription)}\n---\n\n${adapter}\n\n${body.trimStart()}`;
}

/**
 * Strip HTML <sub> tags for Gemini CLI output
 * Terminals don't support subscript — Gemini renders these as raw HTML.
 * Converts <sub>text</sub> to italic *(text)* for readable terminal output.
 */
function stripSubTags(content) {
  return content.replace(/<sub>(.*?)<\/sub>/g, '*($1)*');
}

/**
 * Convert Claude Code agent frontmatter to Gemini CLI format
 * Gemini agents use .md files with YAML frontmatter, same as Claude,
 * but with different field names and formats:
 * - tools: must be a YAML array (not comma-separated string)
 * - tool names: must use Gemini built-in names (read_file, not Read)
 * - color: must be removed (causes validation error)
 * - mcp__* tools: must be excluded (auto-discovered at runtime)
 */
function convertClaudeToGeminiAgent(content) {
  if (!content.startsWith('---')) return content;

  const endIndex = content.indexOf('---', 3);
  if (endIndex === -1) return content;

  const frontmatter = content.substring(3, endIndex).trim();
  const body = content.substring(endIndex + 3);

  const lines = frontmatter.split('\n');
  const newLines = [];
  let inAllowedTools = false;
  const tools = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Convert allowed-tools YAML array to tools list
    if (trimmed.startsWith('allowed-tools:')) {
      inAllowedTools = true;
      continue;
    }

    // Handle inline tools: field (comma-separated string)
    if (trimmed.startsWith('tools:')) {
      const toolsValue = trimmed.substring(6).trim();
      if (toolsValue) {
        const parsed = toolsValue.split(',').map(t => t.trim()).filter(t => t);
        for (const t of parsed) {
          const mapped = convertGeminiToolName(t);
          if (mapped) tools.push(mapped);
        }
      } else {
        // tools: with no value means YAML array follows
        inAllowedTools = true;
      }
      continue;
    }

    // Strip color field (not supported by Gemini CLI, causes validation error)
    if (trimmed.startsWith('color:')) continue;

    // Collect allowed-tools/tools array items
    if (inAllowedTools) {
      if (trimmed.startsWith('- ')) {
        const mapped = convertGeminiToolName(trimmed.substring(2).trim());
        if (mapped) tools.push(mapped);
        continue;
      } else if (trimmed && !trimmed.startsWith('-')) {
        inAllowedTools = false;
      }
    }

    if (!inAllowedTools) {
      newLines.push(line);
    }
  }

  // Add tools as YAML array (Gemini requires array format)
  if (tools.length > 0) {
    newLines.push('tools:');
    for (const tool of tools) {
      newLines.push(`  - ${tool}`);
    }
  }

  const newFrontmatter = newLines.join('\n').trim();

  // Escape ${VAR} patterns in agent body for Gemini CLI compatibility.
  // Gemini's templateString() treats all ${word} patterns as template variables
  // and throws "Template validation failed: Missing required input parameters"
  // when they can't be resolved. GSD agents use ${PHASE}, ${PLAN}, etc. as
  // shell variables in bash code blocks — convert to $VAR (no braces) which
  // is equivalent bash and invisible to Gemini's /\$\{(\w+)\}/g regex.
  const escapedBody = body.replace(/\$\{(\w+)\}/g, '$$$1');

  return `---\n${newFrontmatter}\n---${stripSubTags(escapedBody)}`;
}

function convertClaudeToOpencodeFrontmatter(content) {
  // Replace tool name references in content (applies to all files)
  let convertedContent = content;
  convertedContent = convertedContent.replace(/\bAskUserQuestion\b/g, 'question');
  convertedContent = convertedContent.replace(/\bSlashCommand\b/g, 'skill');
  convertedContent = convertedContent.replace(/\bTodoWrite\b/g, 'todowrite');
  // Replace /gsd:command with /gsd-command for opencode (flat command structure)
  convertedContent = convertedContent.replace(/\/gsd:/g, '/gsd-');
  // Replace ~/.claude with ~/.config/opencode (OpenCode's correct config location)
  convertedContent = convertedContent.replace(/~\/\.claude\b/g, '~/.config/opencode');
  // Replace general-purpose subagent type with OpenCode's equivalent "general"
  convertedContent = convertedContent.replace(/subagent_type="general-purpose"/g, 'subagent_type="general"');

  // Check if content has frontmatter
  if (!convertedContent.startsWith('---')) {
    return convertedContent;
  }

  // Find the end of frontmatter
  const endIndex = convertedContent.indexOf('---', 3);
  if (endIndex === -1) {
    return convertedContent;
  }

  const frontmatter = convertedContent.substring(3, endIndex).trim();
  const body = convertedContent.substring(endIndex + 3);

  // Parse frontmatter line by line (simple YAML parsing)
  const lines = frontmatter.split('\n');
  const newLines = [];
  let inAllowedTools = false;
  const allowedTools = [];

  for (const line of lines) {
    const trimmed = line.trim();

    // Detect start of allowed-tools array
    if (trimmed.startsWith('allowed-tools:')) {
      inAllowedTools = true;
      continue;
    }

    // Detect inline tools: field (comma-separated string)
    if (trimmed.startsWith('tools:')) {
      const toolsValue = trimmed.substring(6).trim();
      if (toolsValue) {
        // Parse comma-separated tools
        const tools = toolsValue.split(',').map(t => t.trim()).filter(t => t);
        allowedTools.push(...tools);
      }
      continue;
    }

    // Remove name: field - opencode uses filename for command name
    if (trimmed.startsWith('name:')) {
      continue;
    }

    // Convert color names to hex for opencode
    if (trimmed.startsWith('color:')) {
      const colorValue = trimmed.substring(6).trim().toLowerCase();
      const hexColor = colorNameToHex[colorValue];
      if (hexColor) {
        newLines.push(`color: "${hexColor}"`);
      } else if (colorValue.startsWith('#')) {
        // Validate hex color format (#RGB or #RRGGBB)
        if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$/i.test(colorValue)) {
          // Already hex and valid, keep as is
          newLines.push(line);
        }
        // Skip invalid hex colors
      }
      // Skip unknown color names
      continue;
    }

    // Collect allowed-tools items
    if (inAllowedTools) {
      if (trimmed.startsWith('- ')) {
        allowedTools.push(trimmed.substring(2).trim());
        continue;
      } else if (trimmed && !trimmed.startsWith('-')) {
        // End of array, new field started
        inAllowedTools = false;
      }
    }

    // Keep other fields (including name: which opencode ignores)
    if (!inAllowedTools) {
      newLines.push(line);
    }
  }

  // Add tools object if we had allowed-tools or tools
  if (allowedTools.length > 0) {
    newLines.push('tools:');
    for (const tool of allowedTools) {
      newLines.push(`  ${convertToolName(tool)}: true`);
    }
  }

  // Rebuild frontmatter (body already has tool names converted)
  const newFrontmatter = newLines.join('\n').trim();
  return `---\n${newFrontmatter}\n---${body}`;
}

/**
 * Convert Claude Code markdown command to Cline workflow format
 * Cline workflows live in ~/Documents/Cline/Workflows/ (global) or .clinerules/workflows/ (local)
 * - Strips Claude-specific frontmatter fields (allowed-tools, name, color)
 * - Converts /gsd: prefix to /gsd- (flat workflow naming)
 * - Replaces ~/.claude references with ~/Documents/Cline
 * - Transforms <execution_context> @file refs to lazy read_file instructions
 *   (prevents Cline from eagerly loading all files at once → context overflow)
 * - Strips @ from @./path in body text to prevent accidental eager loading
 * @param {string} content - Markdown file content with YAML frontmatter
 * @returns {string} - Cline-compatible markdown content
 */
function convertClaudeToClineFrontmatter(content) {
  // Replace /gsd:command with /gsd-command (flat workflow structure)
  let convertedContent = content.replace(/\/gsd:/g, '/gsd-');
  // Replace ~/.claude with ~/Documents/Cline (Cline's config location)
  convertedContent = convertedContent.replace(/~\/\.claude\b/g, '~/Documents/Cline');
  // Replace general-purpose subagent type with a generic hint
  convertedContent = convertedContent.replace(/subagent_type="general-purpose"/g, 'subagent_type="general"');

  // Transform <execution_context> blocks:
  // Cline treats @file references as eager file loads — replace with on-demand instructions.
  // This is the main cause of "context length exceeded" errors when using GSD in Cline.
  convertedContent = convertedContent.replace(
    /<execution_context>([\s\S]*?)<\/execution_context>/g,
    (match, inner) => {
      const files = [];
      inner.replace(/@(\S+)/g, (_, fp) => files.push(fp));
      if (files.length === 0) return match;
      const fileList = files.map((fp, i) => {
        if (i === 0) return `- ${fp} — **read this first** with the read_file tool (contains the main workflow)`;
        return `- ${fp} — load on-demand with read_file when needed`;
      }).join('\n');
      return `<execution_context>\n` +
        `IMPORTANT: Do NOT load all files upfront — this causes context overflow.\n` +
        `Use the read_file tool to load each file on-demand as you need it:\n` +
        `${fileList}\n` +
        `</execution_context>`;
    }
  );

  // Strip @ from file references in <process> blocks.
  // Matches @./path, @.gsd/, @.clinerules/ etc. — plain paths won't trigger eager loading.
  convertedContent = convertedContent.replace(
    /(<process>[\s\S]*?<\/process>)/g,
    (block) => block.replace(/@(\.[\w/\\][^\s,)<>]*\.md)/g, '$1')
  );

  if (!convertedContent.startsWith('---')) {
    return convertedContent;
  }

  const endIndex = convertedContent.indexOf('---', 3);
  if (endIndex === -1) return convertedContent;

  const frontmatter = convertedContent.substring(3, endIndex).trim();
  const body = convertedContent.substring(endIndex + 3);

  const lines = frontmatter.split('\n');
  const newLines = [];
  let inAllowedTools = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // Remove allowed-tools (Claude Code specific)
    if (trimmed.startsWith('allowed-tools:')) {
      inAllowedTools = true;
      continue;
    }

    // Remove name: field (workflow name comes from filename in Cline)
    if (trimmed.startsWith('name:')) continue;

    // Remove color: field (not supported by Cline)
    if (trimmed.startsWith('color:')) continue;

    // Skip allowed-tools array items
    if (inAllowedTools) {
      if (trimmed.startsWith('- ')) continue;
      else if (trimmed && !trimmed.startsWith('-')) inAllowedTools = false;
    }

    if (!inAllowedTools) {
      newLines.push(line);
    }
  }

  // Inject Cline compatibility note into the body
  const clineAdapterNote = `\n<cline_adapter>\n` +
    `Cline execution notes:\n` +
    `- Load files with read_file on-demand, NOT all at once (prevents context overflow)\n` +
    `- For parallel research steps, use Cline subagents (Settings → Features → Agent → Subagents):\n` +
    `  Ask: "Use subagents to investigate [topic A], [topic B], and [topic C] in parallel"\n` +
    `- Subagents are read-only; only the main agent writes files\n` +
    `- Next GSD commands use /gsd-command-name format (e.g. /gsd-plan-phase 1)\n` +
    `</cline_adapter>\n`;

  const newFrontmatter = newLines.join('\n').trim();
  if (!newFrontmatter) {
    return clineAdapterNote + body.trimStart();
  }
  return `---\n${newFrontmatter}\n---${clineAdapterNote}${body}`;
}

/**
 * Convert Claude Code markdown command to Gemini TOML format
 * @param {string} content - Markdown file content with YAML frontmatter
 * @returns {string} - TOML content
 */
function convertClaudeToGeminiToml(content) {
  // Check if content has frontmatter
  if (!content.startsWith('---')) {
    return `prompt = ${JSON.stringify(content)}\n`;
  }

  const endIndex = content.indexOf('---', 3);
  if (endIndex === -1) {
    return `prompt = ${JSON.stringify(content)}\n`;
  }

  const frontmatter = content.substring(3, endIndex).trim();
  const body = content.substring(endIndex + 3).trim();
  
  // Extract description from frontmatter
  let description = '';
  const lines = frontmatter.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('description:')) {
      description = trimmed.substring(12).trim();
      break;
    }
  }

  // Construct TOML
  let toml = '';
  if (description) {
    toml += `description = ${JSON.stringify(description)}\n`;
  }
  
  toml += `prompt = ${JSON.stringify(body)}\n`;
  
  return toml;
}

/**
 * Copy commands to a flat structure for OpenCode
 * OpenCode expects: command/gsd-help.md (invoked as /gsd-help)
 * Source structure: commands/gsd/help.md
 * 
 * @param {string} srcDir - Source directory (e.g., commands/gsd/)
 * @param {string} destDir - Destination directory (e.g., command/)
 * @param {string} prefix - Prefix for filenames (e.g., 'gsd')
 * @param {string} pathPrefix - Path prefix for file references
 * @param {string} runtime - Target runtime ('claude' or 'opencode')
 */
/**
 * Return a fully self-contained Cline-native command file for commands that
 * cannot be reliably translated from Claude Code (e.g. those using Task() agents).
 * Returns null for commands that work fine with standard transformation.
 * @param {string} commandName - e.g. 'gsd-map-codebase'
 * @param {string} pathPrefix - e.g. '.gsd/' or '~/Documents/Cline/'
 */
function getClineCommandOverride(commandName, pathPrefix) {
  if (commandName === 'gsd-map-codebase') {
    const tools = `${pathPrefix}get-shit-done/bin/gsd-tools.cjs`;
    return `---
description: Analyze existing codebase and write structured reference docs to .planning/codebase/
argument-hint: "[optional: specific area, e.g. 'api' or 'auth']"
---
<cline_adapter>
Cline execution notes:
- You are the main agent. Do NOT try to spawn sub-agents or run bash commands to invoke agents.
- Use read_file, list_files, execute_command, and write_file directly.
- Next GSD commands use /gsd-command-name format (e.g. /gsd-new-project)
</cline_adapter>

<objective>
Analyze the existing codebase and write 7 structured reference documents to .planning/codebase/.
These docs are used by GSD for planning and execution. You write all documents yourself — no agents needed.

Output files:
- .planning/codebase/STACK.md
- .planning/codebase/INTEGRATIONS.md
- .planning/codebase/ARCHITECTURE.md
- .planning/codebase/STRUCTURE.md
- .planning/codebase/CONVENTIONS.md
- .planning/codebase/TESTING.md
- .planning/codebase/CONCERNS.md
</objective>

<process>

**Step 1 — Initialize**

\`\`\`bash
node ${tools} init map-codebase
\`\`\`

Extract from JSON output: \`commit_docs\`, \`codebase_dir_exists\`, \`existing_maps\`.

**Step 2 — Check existing maps**

If \`codebase_dir_exists\` is true, run:
\`\`\`bash
ls -la .planning/codebase/
\`\`\`

Ask user:
- **Refresh** — Delete existing and remap
- **Skip** — Use existing as-is (exit workflow)

If "Refresh": \`rm -rf .planning/codebase/\`
If "Skip": Exit.

**Step 3 — Create directory**

\`\`\`bash
mkdir -p .planning/codebase
\`\`\`

**Step 4 — Analyze and write all 7 documents**

Do each round in order. Read the relevant files first, then write the document.

---

**Round 1: Tech stack**

Read: package.json, requirements.txt, go.mod, Cargo.toml, pom.xml, build.gradle (whichever exist).
Also read the main entry point file.

Write \`.planning/codebase/STACK.md\` with:
- Primary language(s) and runtime version
- Frameworks (web, ORM, testing, etc.) with versions
- Build / bundling tools
- Package manager
- Key dev dependencies
- How environment config is handled (.env, config files, etc.)

Write \`.planning/codebase/INTEGRATIONS.md\` with:
- External HTTP APIs called (and their purpose)
- Databases / data stores (with driver/ORM used)
- Authentication providers (OAuth, JWT, sessions, etc.)
- Background jobs, queues, or message brokers
- File storage, CDN, email, or other cloud services

---

**Round 2: Architecture and structure**

Run \`ls -la\` on the root and main source directories.
Read routing files, main module files, and service/controller/handler files.

Write \`.planning/codebase/ARCHITECTURE.md\` with:
- Architectural pattern (MVC, layered, hexagonal, monorepo, etc.)
- Main layers and their responsibilities
- Request/response data flow (step by step)
- Key abstractions (interfaces, base classes, middleware)
- Entry points (main.ts, index.js, app.py, etc.)

Write \`.planning/codebase/STRUCTURE.md\` with:
- Full top-level directory layout with purpose of each dir
- Where features / domains / modules live
- File and directory naming conventions
- Where tests, scripts, configs, and static assets live
- Any monorepo packages or workspaces

---

**Round 3: Code quality**

Read 3-5 representative source files across different layers.
Read test files and linting/formatting config (.eslintrc, .prettierrc, pyproject.toml, etc.).

Write \`.planning/codebase/CONVENTIONS.md\` with:
- Indentation and formatting style
- Naming conventions (files, variables, functions, classes)
- Import/module organization patterns
- Common abstractions and patterns used throughout
- Error handling approach (try/catch, Result types, etc.)
- Comment and documentation style

Write \`.planning/codebase/TESTING.md\` with:
- Test framework(s) in use
- Test file naming and location conventions
- Unit vs. integration vs. e2e test split
- Mocking strategy (manual mocks, jest.mock, etc.)
- Test helpers and fixtures
- How to run tests locally

---

**Round 4: Concerns**

Review README, CHANGELOG (if present), and the documents you just wrote.
Look for: TODO/FIXME comments, deprecated code, missing tests, security risks, performance issues.

Write \`.planning/codebase/CONCERNS.md\` with:
- Known technical debt (with file paths where possible)
- Missing test coverage areas
- Security risks or exposed credentials
- Performance bottlenecks or N+1 query risks
- Undocumented or fragile areas
- Outdated dependencies or deprecated patterns

---

**Step 5 — Verify**

\`\`\`bash
ls -la .planning/codebase/
\`\`\`

All 7 files should exist. If any are missing, write them now.

**Step 6 — Commit** (only if \`commit_docs\` is true)

\`\`\`bash
node ${tools} commit "docs: map existing codebase" --files .planning/codebase/STACK.md .planning/codebase/INTEGRATIONS.md .planning/codebase/ARCHITECTURE.md .planning/codebase/STRUCTURE.md .planning/codebase/CONVENTIONS.md .planning/codebase/TESTING.md .planning/codebase/CONCERNS.md
\`\`\`

**Step 7 — Complete**

Show a summary:
\`\`\`
Codebase mapping complete.

Created .planning/codebase/:
  STACK.md          — Technologies and dependencies
  INTEGRATIONS.md   — External services and APIs
  ARCHITECTURE.md   — System design and patterns
  STRUCTURE.md      — Directory layout and organization
  CONVENTIONS.md    — Code style and patterns
  TESTING.md        — Test structure and practices
  CONCERNS.md       — Technical debt and issues

Next step: run /gsd-new-project
\`\`\`

</process>
`;
  }

  if (commandName === 'gsd-debug') {
    const tools = `${pathPrefix}get-shit-done/bin/gsd-tools.cjs`;
    return `---
description: Debug issues using systematic investigation (Cline-native)
argument-hint: "[issue description]"
---
<cline_adapter>
Cline execution notes:
- You are the debugger. Do NOT spawn sub-agents or use Task().
- Investigate directly: use read_file, execute_command (bash), write_file.
- Next GSD commands use /gsd-command-name format (e.g. /gsd-plan-phase)
</cline_adapter>

<objective>
Debug the issue described in $ARGUMENTS using systematic investigation.
Creates .planning/debug/{slug}.md with findings. Applies fix when root cause found.
</objective>

<process>

**Step 1 — Initialize**

\`\`\`bash
INIT=$(node ${tools} state load)
\`\`\`

Extract \`commit_docs\` from JSON.

Check for active debug sessions:
\`\`\`bash
ls .planning/debug/*.md 2>/dev/null | grep -v resolved | head -5
\`\`\`

If active sessions exist AND $ARGUMENTS is empty: read each file's frontmatter (status, issue) and list them. Ask user which to resume or if starting new.

**Step 2 — Gather Symptoms**

Parse $ARGUMENTS for issue description. If empty, use AskUserQuestion:
1. header: "Expected" — question: "What should happen?"
2. header: "Actual" — question: "What happens instead?"
3. header: "Errors" — question: "Any error messages?" (leave blank if none)
4. header: "Reproduce" — question: "How do you trigger it?"

**Step 3 — Create Debug Session File**

\`\`\`bash
mkdir -p .planning/debug
\`\`\`

Generate slug from issue description (lowercase, hyphens, max 40 chars).

Write \`.planning/debug/{slug}.md\`:
\`\`\`markdown
---
status: investigating
issue: {slug}
started: {date}
updated: {date}
---

## Issue

**Expected:** {expected}
**Actual:** {actual}
**Errors:** {errors}
**Reproduce:** {reproduction}

## Investigation

<!-- Findings added below as you investigate -->

## Root Cause

<!-- Filled when found -->

## Fix

<!-- Filled when applied -->
\`\`\`

**Step 4 — Investigate Inline**

You are the debugger. Investigate systematically:

1. **Read**: Read the source files most likely related to the issue (use read_file).
2. **Trace**: Trace the code path for the failing behavior.
3. **Check recent changes**: Run \`git log --oneline -15\` and \`git diff HEAD~5..HEAD\` for relevant changes.
4. **Reproduce**: Try to trigger the issue with execute_command.
5. **Hypothesize**: Form a hypothesis about the root cause.
6. **Test hypothesis**: Check the code or run commands that would confirm/deny it.
7. **Iterate**: If wrong, revise and test again.

Document findings in the debug file as you go. When root cause is clear, proceed to Step 5.

**Step 5 — Document Root Cause**

Update .planning/debug/{slug}.md:
\`\`\`markdown
## Root Cause

{clear explanation — specific file:line references where the bug is}

## Evidence
- {file:line} — {what is wrong}
- {command output} — {what confirms the cause}
\`\`\`

Present to user:
\`\`\`
Root cause found: {slug}

{root cause in 1-2 sentences}

Options:
- Fix now — Apply the fix directly
- Plan fix — Note for /gsd-plan-phase --gaps
- Done — You will fix it manually
\`\`\`

Use AskUserQuestion:
- header: "Fix"
- question: "How do you want to proceed?"
- options: "Fix now" / "Plan fix" / "Done"

**Step 6 — Apply Fix (if "Fix now")**

Apply the fix to the relevant files.

Commit:
\`\`\`bash
node ${tools} commit "fix: {brief description}" --files {fixed_files}
\`\`\`

**Step 7 — Archive Session**

Update debug file — set \`status: resolved\` and document the fix:
\`\`\`markdown
## Fix

{What was changed and why it works}
\`\`\`

Move to resolved:
\`\`\`bash
mkdir -p .planning/debug/resolved
mv .planning/debug/{slug}.md .planning/debug/resolved/{slug}.md
\`\`\`

**Step 8 — Complete**

Display:
\`\`\`
Debug complete: {slug}

Root Cause: {brief root cause}
Status: {Fixed | Documented for planning | Manual}
Session: .planning/debug/{resolved_or_active}/{slug}.md
\`\`\`

</process>
`;
  }

  if (commandName === 'gsd-research-phase') {
    const tools = `${pathPrefix}get-shit-done/bin/gsd-tools.cjs`;
    return `---
description: Research how to implement a phase — standalone (usually use /gsd-plan-phase instead)
argument-hint: "[phase]"
---
<cline_adapter>
Cline execution notes:
- You are the researcher. Do NOT spawn sub-agents or use Task().
- Use read_file, execute_command (bash), write_file directly.
- Use WebSearch if available for up-to-date ecosystem research.
- Next GSD commands use /gsd-command-name format (e.g. /gsd-plan-phase)
</cline_adapter>

<objective>
Research implementation approach for phase $ARGUMENTS.
Writes RESEARCH.md to the phase directory for use by /gsd-plan-phase.
Note: /gsd-plan-phase integrates research automatically — use this command when
you want to research without planning, or to re-research after planning.
</objective>

<process>

**Step 1 — Initialize**

\`\`\`bash
INIT=$(node ${tools} init phase-op "$ARGUMENTS")
\`\`\`

Parse JSON: \`phase_dir\`, \`phase_number\`, \`phase_name\`, \`phase_found\`, \`padded_phase\`, \`phase_slug\`, \`commit_docs\`, \`state_path\`, \`requirements_path\`, \`context_path\`.

If \`phase_found\` is false: Error and exit.

**Step 2 — Validate Phase**

\`\`\`bash
PHASE_INFO=$(node ${tools} roadmap get-phase "$ARGUMENTS")
\`\`\`

If \`found\` is false: Error — phase not in roadmap.
If found: extract \`phase_number\`, \`phase_name\`, \`goal\`.

**Step 3 — Check Existing Research**

Check for existing RESEARCH.md using \`phase_dir\` from init:
\`\`\`bash
ls "$phase_dir"/*-RESEARCH.md 2>/dev/null
\`\`\`

If exists: Use AskUserQuestion:
- header: "Research"
- question: "Research already exists for Phase {phase_number}. What would you like to do?"
- options: "Update — Re-research and overwrite" | "View — Show existing research" | "Skip — Use existing as-is"

If "View": read_file the existing RESEARCH.md and display it, then offer "Update / Skip".
If "Skip": exit.
If "Update" or no existing: continue.

**Step 4 — Research Phase Inline**

Display banner:
\`\`\`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► RESEARCHING PHASE {phase_number}: {phase_name}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
\`\`\`

You are the researcher. Read these files first:
- {context_path} — Phase context from discuss-phase (if exists, read_file)
- {requirements_path} — Project requirements (read_file)
- {state_path} — Project state and decisions (read_file)
- ./CLAUDE.md — Project guidelines (if exists, read_file)

Answer: "What do I NOT know that I don't know about implementing Phase {phase_number}: {phase_name}?"

Research systematically (use WebSearch if available for current library versions):

1. **Standard Stack** — What are the standard libraries/frameworks for this type of work in 2025? Be prescriptive: "Use X vY" not "Consider X or Y".
2. **Architecture Patterns** — How is this type of system typically structured?
3. **Don't Hand-Roll** — What should NOT be built from scratch? What established solutions exist?
4. **Common Pitfalls** — What do developers typically get wrong? What to avoid?
5. **Code Examples** — What do typical implementations look like? Key patterns?

Verify critical claims (especially library versions) with official docs where possible.

**Step 5 — Write RESEARCH.md**

Create phase directory if needed:
\`\`\`bash
mkdir -p "$phase_dir"
\`\`\`

Write \`{phase_dir}/{padded_phase}-RESEARCH.md\`:
\`\`\`markdown
# Phase {phase_number}: {phase_name} — Research

**Date:** {date}
**Mode:** ecosystem

## Standard Stack

{Libraries and frameworks — with versions. "Use X vY" format. Be prescriptive.}

## Architecture Patterns

{How this type of system is typically structured}

## Don't Hand-Roll

{What NOT to build from scratch — use these established solutions instead}

## Common Pitfalls

{What to avoid and why — specific to this domain}

## Code Examples

{Key patterns and references relevant to this phase}

## Confidence

{Low/medium/high per section. Note what was verified vs assumed.}

---
## RESEARCH COMPLETE

Phase: {phase_number} — {phase_name}
Date: {date}
\`\`\`

Commit (if \`commit_docs\` is true):
\`\`\`bash
node ${tools} commit "docs(phase-{padded_phase}): add research" --files "{phase_dir}/{padded_phase}-RESEARCH.md"
\`\`\`

**Step 6 — Present Results**

Display:
\`\`\`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
 GSD ► RESEARCH COMPLETE ✓
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Phase {phase_number}: {phase_name}

Key Findings:
- Stack: {main technologies}
- Main pitfall: {top concern}

File: {phase_dir}/{padded_phase}-RESEARCH.md

───────────────────────────────────────────────────────────────

## ▶ Next Up

/gsd-plan-phase {phase_number}

<sub>/clear first → fresh context window</sub>

───────────────────────────────────────────────────────────────
\`\`\`

</process>
`;
  }

  return null;
}

function copyFlattenedCommands(srcDir, destDir, prefix, pathPrefix, runtime) {
  if (!fs.existsSync(srcDir)) {
    return;
  }
  
  // Remove old gsd-*.md files before copying new ones
  if (fs.existsSync(destDir)) {
    for (const file of fs.readdirSync(destDir)) {
      if (file.startsWith(`${prefix}-`) && file.endsWith('.md')) {
        fs.unlinkSync(path.join(destDir, file));
      }
    }
  } else {
    fs.mkdirSync(destDir, { recursive: true });
  }
  
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    
    if (entry.isDirectory()) {
      // Recurse into subdirectories, adding to prefix
      // e.g., commands/gsd/debug/start.md -> command/gsd-debug-start.md
      copyFlattenedCommands(srcPath, destDir, `${prefix}-${entry.name}`, pathPrefix, runtime);
    } else if (entry.name.endsWith('.md')) {
      // Flatten: help.md -> gsd-help.md
      const baseName = entry.name.replace('.md', '');
      const destName = `${prefix}-${baseName}.md`;
      const destPath = path.join(destDir, destName);

      // For Cline: check if this command has a native override (self-contained, no Task())
      if (runtime === 'cline') {
        const overrideContent = getClineCommandOverride(`${prefix}-${baseName}`, pathPrefix);
        if (overrideContent) {
          fs.writeFileSync(destPath, overrideContent);
          continue;
        }
      }

      let content = fs.readFileSync(srcPath, 'utf8');
      const globalClaudeRegex = /~\/\.claude\//g;
      const localClaudeRegex = /\.\/\.claude\//g;
      const opencodeDirRegex = /~\/\.opencode\//g;
      content = content.replace(globalClaudeRegex, pathPrefix);
      content = content.replace(localClaudeRegex, `./${getDirName(runtime)}/`);
      content = content.replace(opencodeDirRegex, pathPrefix);
      content = processAttribution(content, getCommitAttribution(runtime));
      if (runtime === 'cline') {
        content = convertClaudeToClineFrontmatter(content);
      } else {
        content = convertClaudeToOpencodeFrontmatter(content);
      }

      fs.writeFileSync(destPath, content);
    }
  }
}

function listCodexSkillNames(skillsDir, prefix = 'gsd-') {
  if (!fs.existsSync(skillsDir)) return [];
  const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
  return entries
    .filter(entry => entry.isDirectory() && entry.name.startsWith(prefix))
    .filter(entry => fs.existsSync(path.join(skillsDir, entry.name, 'SKILL.md')))
    .map(entry => entry.name)
    .sort();
}

function copyCommandsAsCodexSkills(srcDir, skillsDir, prefix, pathPrefix, runtime) {
  if (!fs.existsSync(srcDir)) {
    return;
  }

  fs.mkdirSync(skillsDir, { recursive: true });

  // Remove previous GSD Codex skills to avoid stale command skills.
  const existing = fs.readdirSync(skillsDir, { withFileTypes: true });
  for (const entry of existing) {
    if (entry.isDirectory() && entry.name.startsWith(`${prefix}-`)) {
      fs.rmSync(path.join(skillsDir, entry.name), { recursive: true });
    }
  }

  function recurse(currentSrcDir, currentPrefix) {
    const entries = fs.readdirSync(currentSrcDir, { withFileTypes: true });

    for (const entry of entries) {
      const srcPath = path.join(currentSrcDir, entry.name);
      if (entry.isDirectory()) {
        recurse(srcPath, `${currentPrefix}-${entry.name}`);
        continue;
      }

      if (!entry.name.endsWith('.md')) {
        continue;
      }

      const baseName = entry.name.replace('.md', '');
      const skillName = `${currentPrefix}-${baseName}`;
      const skillDir = path.join(skillsDir, skillName);
      fs.mkdirSync(skillDir, { recursive: true });

      let content = fs.readFileSync(srcPath, 'utf8');
      const globalClaudeRegex = /~\/\.claude\//g;
      const localClaudeRegex = /\.\/\.claude\//g;
      const codexDirRegex = /~\/\.codex\//g;
      content = content.replace(globalClaudeRegex, pathPrefix);
      content = content.replace(localClaudeRegex, `./${getDirName(runtime)}/`);
      content = content.replace(codexDirRegex, pathPrefix);
      content = processAttribution(content, getCommitAttribution(runtime));
      content = convertClaudeCommandToCodexSkill(content, skillName);

      fs.writeFileSync(path.join(skillDir, 'SKILL.md'), content);
    }
  }

  recurse(srcDir, prefix);
}

/**
 * Patch ALL workflow logic files for Cline: replace Task() code blocks with inline
 * execution instructions. Cline has no Task() tool — the main agent executes all
 * work sequentially and inline.
 *
 * Scans line-by-line to reliably detect multi-line Task() calls inside code fences.
 * Only modifies files that contain Task(; other files are returned unchanged.
 *
 * @param {string} content - Workflow file content (after path prefix and /gsd: replacements)
 * @returns {string} - Patched content safe for Cline execution
 */
function patchClineWorkflowTaskCalls(content) {
  // Fast bail-out: skip files with no Task() calls
  if (!content.includes('Task(')) {
    return content;
  }

  const preamble = `<cline_mode>
CLINE EXECUTION: No Task() tool available. For every Task() call in this workflow:
- Read the listed files yourself using read_file
- Execute the described work inline (research, plan, write, verify, execute code)
- Write output files directly with write_file
- Continue to the next step when done
Do NOT attempt to run Task() as a bash command or spawn sub-agents.
</cline_mode>
`;

  // Replace code blocks containing Task( with inline execution instructions.
  // Line-by-line scan handles multi-line Task() calls reliably.
  const lines = content.split('\n');
  const result = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // Check for opening code fence (``` with optional language tag)
    if (trimmed.match(/^```[a-zA-Z0-9]*$/)) {
      // Scan ahead for closing ``` and detect if block has Task(
      let j = i + 1;
      let hasTask = false;
      let blockLines = [];
      let closeIdx = -1;

      while (j < lines.length) {
        if (lines[j].trim() === '```') {
          closeIdx = j;
          break;
        }
        if (lines[j].trim().startsWith('Task(')) {
          hasTask = true;
        }
        blockLines.push(lines[j]);
        j++;
      }

      if (hasTask && closeIdx !== -1) {
        const blockStr = blockLines.join('\n');
        const descMatch = blockStr.match(/description="([^"]+)"/);
        const desc = descMatch ? descMatch[1] : 'this step';
        const subtypeMatch = blockStr.match(/subagent_type="([^"]+)"/);
        const subtype = subtypeMatch ? subtypeMatch[1] : 'the agent';

        // Detect auto-advance chains (Task() spawning the next GSD command):
        // These cannot be replicated in Cline — tell user to run next cmd manually.
        const isAutoAdvance =
          (blockStr.includes('--auto') &&
            (blockStr.includes('plan-phase') ||
              blockStr.includes('execute-phase') ||
              blockStr.includes('discuss-phase'))) ||
          blockStr.includes('--no-transition');

        if (isAutoAdvance) {
          result.push(
            `**[CLINE: Auto-advance not supported]** Cline cannot chain commands internally. Display the next command for the user to run manually (e.g., \`/gsd-plan-phase {phase}\`) and stop.`
          );
        } else {
          result.push(
            `**[CLINE: Execute "${desc}" inline]** You are the ${subtype}. Read the files listed in the \`<files_to_read>\` context above, execute the task directly, and write all output files. Do NOT run Task() as a command.`
          );
        }

        i = closeIdx + 1;
        continue;
      }
    }

    result.push(lines[i]);
    i++;
  }

  return preamble + result.join('\n');
}

/**
 * Inject Cline sequential-mode block into map-codebase.md.
 * The map-codebase workflow spawns 4 parallel Task() agents to write documents —
 * Cline has no equivalent and its subagents are read-only.
 * This patches the spawn_agents step to tell Cline to do all analysis and writing
 * itself, sequentially, as the main agent.
 * @param {string} content - map-codebase.md content (after path prefix replacement)
 * @returns {string} - Patched content with Cline sequential mode injected
 */
function patchClineMapCodebase(content) {
  // Replace the entire spawn_agents + collect_confirmations steps with
  // sequential execution instructions for Cline (which has no Task() tool
  // and whose subagents are read-only — they cannot write files).
  const clineSteps = `<step name="spawn_agents">
CLINE MODE: No Task() tool available. You are the main agent — do all analysis and write all 7 documents yourself sequentially. Do NOT try to spawn agents or run bash commands to invoke agents.

**Round 1 — Tech Focus:**
Explore the project: read package.json / requirements.txt / go.mod / Cargo.toml / pom.xml (whichever exists), main entry points, and key config files.
Write these two documents now using the write_file tool:

\`.planning/codebase/STACK.md\`
- Languages and runtime version
- Frameworks and key libraries with versions
- Build tools, bundlers, transpilers
- Environment configuration approach

\`.planning/codebase/INTEGRATIONS.md\`
- External APIs and services called
- Databases and data stores
- Auth providers (OAuth, SAML, etc.)
- Webhooks, queues, messaging

**Round 2 — Architecture Focus:**
List directory structure, read main source files, routing layer, service layer.
Write:

\`.planning/codebase/ARCHITECTURE.md\`
- Architectural pattern (MVC / layered / hexagonal / microservices / etc.)
- Layer breakdown and responsibilities
- Data flow from request to response
- Key abstractions and entry points

\`.planning/codebase/STRUCTURE.md\`
- Full directory layout with purpose of each top-level dir
- Where features / modules live
- Naming conventions for files and directories
- Where tests, configs, and scripts live

**Round 3 — Quality Focus:**
Read representative source files, test files, linting config.
Write:

\`.planning/codebase/CONVENTIONS.md\`
- Code style rules (tabs/spaces, quotes, semicolons)
- Naming patterns (camelCase, snake_case, etc.)
- Common patterns used (hooks, decorators, middleware)
- Error handling conventions

\`.planning/codebase/TESTING.md\`
- Test framework(s) in use
- Test file location conventions
- Mocking strategy and test helpers
- How to run tests

**Round 4 — Concerns Focus:**
Read README, CHANGELOG, and previous documents to identify gaps and risks.
Write:

\`.planning/codebase/CONCERNS.md\`
- Known technical debt
- Potential security issues
- Performance bottlenecks
- Fragile or undocumented areas

After writing all 7 documents, continue to verify_output.
</step>

<step name="collect_confirmations">
CLINE MODE: All documents were written by main agent in spawn_agents step. Continue directly to verify_output.
</step>`;

  // Replace both spawn_agents and collect_confirmations steps entirely
  return content.replace(
    /<step name="spawn_agents">[\s\S]*?<\/step>(\s*\n\s*<step name="collect_confirmations">[\s\S]*?<\/step>)?/,
    clineSteps
  );
}

/**
 * Convert "Run /gsd-X. Exit command." patterns in workflow logic files for Cline.
 * Claude Code uses the Task() tool to spawn sub-agents; Cline has no equivalent.
 * When workflow says "Run /gsd-map-codebase. Exit command.", Cline tries to run
 * /gsd-map-codebase as a bash shell command and fails.
 * Instead, rewrite to: "load the workflow file with read_file and execute inline".
 * @param {string} content - Markdown workflow content (after /gsd: → /gsd- replacement)
 * @param {string} pathPrefix - Path prefix like '.gsd/' or '~/Documents/Cline/'
 */
function convertClineExitCommandToInline(content, pathPrefix) {
  // Map from /gsd-command-name → workflow file path suffix
  const commandToWorkflow = {
    'gsd-map-codebase': 'workflows/map-codebase.md',
    'gsd-plan-phase': 'workflows/plan-phase.md',
    'gsd-execute-phase': 'workflows/execute-phase.md',
    'gsd-verify-work': 'workflows/verify-work.md',
    'gsd-discuss-phase': 'workflows/discuss-phase.md',
    'gsd-new-project': 'workflows/new-project.md',
  };

  // Pattern: code fence block containing `Run /gsd-COMMAND ...` followed by `Exit command.`
  // The source format is:
  //   ```
  //   Run `/gsd-map-codebase` first, then return to ...
  //   ```
  //   Exit command.
  // Replace with inline execution instruction using read_file.
  return content.replace(
    /```\nRun `\/([a-z-]+)`[^\n]*\n```\nExit command\./g,
    (match, cmd) => {
      const workflowRel = commandToWorkflow[cmd];
      if (!workflowRel) return match;  // Unknown command — leave as-is
      const workflowPath = `${pathPrefix}get-shit-done/${workflowRel}`;
      return `Use the read_file tool to load \`${workflowPath}\` and execute it end-to-end inline, then continue from the next step.`;
    }
  );
}

/**
 * Recursively copy directory, replacing paths in .md files
 * Deletes existing destDir first to remove orphaned files from previous versions
 * @param {string} srcDir - Source directory
 * @param {string} destDir - Destination directory
 * @param {string} pathPrefix - Path prefix for file references
 * @param {string} runtime - Target runtime ('claude', 'opencode', 'gemini', 'codex')
 */
function copyWithPathReplacement(srcDir, destDir, pathPrefix, runtime, isCommand = false) {
  const isOpencode = runtime === 'opencode';
  const isCodex = runtime === 'codex';
  const dirName = getDirName(runtime);

  // Clean install: remove existing destination to prevent orphaned files
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true });
  }
  fs.mkdirSync(destDir, { recursive: true });

  const entries = fs.readdirSync(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      copyWithPathReplacement(srcPath, destPath, pathPrefix, runtime, isCommand);
    } else if (entry.name.endsWith('.md')) {
      // Replace ~/.claude/ and ./.claude/ with runtime-appropriate paths
      let content = fs.readFileSync(srcPath, 'utf8');
      const globalClaudeRegex = /~\/\.claude\//g;
      const localClaudeRegex = /\.\/\.claude\//g;
      content = content.replace(globalClaudeRegex, pathPrefix);
      content = content.replace(localClaudeRegex, `./${dirName}/`);
      content = processAttribution(content, getCommitAttribution(runtime));

      // Convert frontmatter for opencode compatibility
      if (isOpencode) {
        content = convertClaudeToOpencodeFrontmatter(content);
        fs.writeFileSync(destPath, content);
      } else if (runtime === 'gemini') {
        if (isCommand) {
          // Convert to TOML for Gemini (strip <sub> tags — terminals can't render subscript)
          content = stripSubTags(content);
          const tomlContent = convertClaudeToGeminiToml(content);
          // Replace extension with .toml
          const tomlPath = destPath.replace(/\.md$/, '.toml');
          fs.writeFileSync(tomlPath, tomlContent);
        } else {
          fs.writeFileSync(destPath, content);
        }
      } else if (isCodex) {
        content = convertClaudeToCodexMarkdown(content);
        fs.writeFileSync(destPath, content);
      } else if (runtime === 'cline') {
        // Replace /gsd: command prefix with /gsd- so the AI uses correct Cline command format.
        // The workflow logic files reference /gsd:command-name throughout; without this,
        // Cline misinterprets commands and may try to run them as bash instead of slash commands.
        content = content.replace(/\/gsd:/g, '/gsd-');
        // Patch "Exit command, run /gsd-X" patterns → inline execution instructions.
        // Claude Code uses Task() to spawn sub-agents; Cline has no equivalent.
        // When Cline sees "Run /gsd-map-codebase. Exit command." it tries to execute
        // /gsd-map-codebase as a bash command and fails. Instead, tell it to load the
        // workflow file directly with read_file and execute it inline.
        content = convertClineExitCommandToInline(content, pathPrefix);
        // map-codebase.md: inject sequential-mode block to replace parallel Task() agents.
        // Cline subagents are read-only; the main agent must write all 7 docs sequentially.
        if (entry.name === 'map-codebase.md') {
          content = patchClineMapCodebase(content);
        }
        // All workflow files: replace Task() code blocks with inline execution instructions.
        // Cline has no Task() tool — if it sees Task(...) in a code block it tries to run
        // it as bash. This replaces every such block with an inline execution note so Cline
        // executes the work itself without spawning agents.
        content = patchClineWorkflowTaskCalls(content);
        fs.writeFileSync(destPath, content);
      } else {
        fs.writeFileSync(destPath, content);
      }
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

/**
 * Clean up orphaned files from previous GSD versions
 */
function cleanupOrphanedFiles(configDir) {
  const orphanedFiles = [
    'hooks/gsd-notify.sh',  // Removed in v1.6.x
    'hooks/statusline.js',  // Renamed to gsd-statusline.js in v1.9.0
  ];

  for (const relPath of orphanedFiles) {
    const fullPath = path.join(configDir, relPath);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
      console.log(`  ${green}✓${reset} Removed orphaned ${relPath}`);
    }
  }
}

/**
 * Clean up orphaned hook registrations from settings.json
 */
function cleanupOrphanedHooks(settings) {
  const orphanedHookPatterns = [
    'gsd-notify.sh',  // Removed in v1.6.x
    'hooks/statusline.js',  // Renamed to gsd-statusline.js in v1.9.0
    'gsd-intel-index.js',  // Removed in v1.9.2
    'gsd-intel-session.js',  // Removed in v1.9.2
    'gsd-intel-prune.js',  // Removed in v1.9.2
  ];

  let cleanedHooks = false;

  // Check all hook event types (Stop, SessionStart, etc.)
  if (settings.hooks) {
    for (const eventType of Object.keys(settings.hooks)) {
      const hookEntries = settings.hooks[eventType];
      if (Array.isArray(hookEntries)) {
        // Filter out entries that contain orphaned hooks
        const filtered = hookEntries.filter(entry => {
          if (entry.hooks && Array.isArray(entry.hooks)) {
            // Check if any hook in this entry matches orphaned patterns
            const hasOrphaned = entry.hooks.some(h =>
              h.command && orphanedHookPatterns.some(pattern => h.command.includes(pattern))
            );
            if (hasOrphaned) {
              cleanedHooks = true;
              return false;  // Remove this entry
            }
          }
          return true;  // Keep this entry
        });
        settings.hooks[eventType] = filtered;
      }
    }
  }

  if (cleanedHooks) {
    console.log(`  ${green}✓${reset} Removed orphaned hook registrations`);
  }

  // Fix #330: Update statusLine if it points to old statusline.js path
  if (settings.statusLine && settings.statusLine.command &&
      settings.statusLine.command.includes('statusline.js') &&
      !settings.statusLine.command.includes('gsd-statusline.js')) {
    // Replace old path with new path
    settings.statusLine.command = settings.statusLine.command.replace(
      /statusline\.js/,
      'gsd-statusline.js'
    );
    console.log(`  ${green}✓${reset} Updated statusline path (statusline.js → gsd-statusline.js)`);
  }

  return settings;
}

/**
 * Uninstall GSD from the specified directory for a specific runtime
 * Removes only GSD-specific files/directories, preserves user content
 * @param {boolean} isGlobal - Whether to uninstall from global or local
 * @param {string} runtime - Target runtime ('claude', 'opencode', 'gemini', 'codex')
 */
function uninstall(isGlobal, runtime = 'claude') {
  const isOpencode = runtime === 'opencode';
  const isCodex = runtime === 'codex';
  const isCline = runtime === 'cline';
  const dirName = getDirName(runtime);

  // Get the target directory based on runtime and install type
  const targetDir = isGlobal
    ? getGlobalDir(runtime, explicitConfigDir)
    : path.join(process.cwd(), dirName);

  const locationLabel = isGlobal
    ? targetDir.replace(os.homedir(), '~')
    : targetDir.replace(process.cwd(), '.');

  let runtimeLabel = 'Claude Code';
  if (runtime === 'opencode') runtimeLabel = 'OpenCode';
  if (runtime === 'gemini') runtimeLabel = 'Gemini';
  if (runtime === 'codex') runtimeLabel = 'Codex';
  if (runtime === 'cline') runtimeLabel = 'Cline';

  console.log(`  Uninstalling GSD from ${cyan}${runtimeLabel}${reset} at ${cyan}${locationLabel}${reset}\n`);

  // Check if target directory exists
  if (!fs.existsSync(targetDir)) {
    console.log(`  ${yellow}⚠${reset} Directory does not exist: ${locationLabel}`);
    console.log(`  Nothing to uninstall.\n`);
    return;
  }

  let removedCount = 0;

  // 1. Remove GSD commands/skills
  if (isOpencode) {
    // OpenCode: remove command/gsd-*.md files
    const commandDir = path.join(targetDir, 'command');
    if (fs.existsSync(commandDir)) {
      const files = fs.readdirSync(commandDir);
      for (const file of files) {
        if (file.startsWith('gsd-') && file.endsWith('.md')) {
          fs.unlinkSync(path.join(commandDir, file));
          removedCount++;
        }
      }
      console.log(`  ${green}✓${reset} Removed GSD commands from command/`);
    }
  } else if (isCline) {
    // Cline: remove Workflows/gsd-*.md (global) or workflows/gsd-*.md (local)
    for (const wDir of ['Workflows', 'workflows']) {
      const workflowsDir = path.join(targetDir, wDir);
      if (fs.existsSync(workflowsDir)) {
        const files = fs.readdirSync(workflowsDir);
        let wCount = 0;
        for (const file of files) {
          if (file.startsWith('gsd-') && file.endsWith('.md')) {
            fs.unlinkSync(path.join(workflowsDir, file));
            wCount++;
          }
        }
        if (wCount > 0) {
          removedCount++;
          console.log(`  ${green}✓${reset} Removed GSD workflows from ${wDir}/`);
        }
      }
    }
    // For local uninstalls: remove .gsd/ directory (get-shit-done content lives here,
    // outside .clinerules/ to prevent Cline from auto-loading it as persistent rules)
    if (!isGlobal) {
      const gsdContentDir = path.join(process.cwd(), '.gsd');
      if (fs.existsSync(gsdContentDir)) {
        fs.rmSync(gsdContentDir, { recursive: true });
        removedCount++;
        console.log(`  ${green}✓${reset} Removed .gsd/`);
      }
    }
  } else if (isCodex) {
    // Codex: remove skills/gsd-*/SKILL.md skill directories
    const skillsDir = path.join(targetDir, 'skills');
    if (fs.existsSync(skillsDir)) {
      let skillCount = 0;
      const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory() && entry.name.startsWith('gsd-')) {
          fs.rmSync(path.join(skillsDir, entry.name), { recursive: true });
          skillCount++;
        }
      }
      if (skillCount > 0) {
        removedCount++;
        console.log(`  ${green}✓${reset} Removed ${skillCount} Codex skills`);
      }
    }
  } else {
    // Claude Code & Gemini: remove commands/gsd/ directory
    const gsdCommandsDir = path.join(targetDir, 'commands', 'gsd');
    if (fs.existsSync(gsdCommandsDir)) {
      fs.rmSync(gsdCommandsDir, { recursive: true });
      removedCount++;
      console.log(`  ${green}✓${reset} Removed commands/gsd/`);
    }
  }

  // 2. Remove get-shit-done directory
  const gsdDir = path.join(targetDir, 'get-shit-done');
  if (fs.existsSync(gsdDir)) {
    fs.rmSync(gsdDir, { recursive: true });
    removedCount++;
    console.log(`  ${green}✓${reset} Removed get-shit-done/`);
  }

  // 3. Remove GSD agents (gsd-*.md files only)
  const agentsDir = path.join(targetDir, 'agents');
  if (fs.existsSync(agentsDir)) {
    const files = fs.readdirSync(agentsDir);
    let agentCount = 0;
    for (const file of files) {
      if (file.startsWith('gsd-') && file.endsWith('.md')) {
        fs.unlinkSync(path.join(agentsDir, file));
        agentCount++;
      }
    }
    if (agentCount > 0) {
      removedCount++;
      console.log(`  ${green}✓${reset} Removed ${agentCount} GSD agents`);
    }
  }

  // 4. Remove GSD hooks
  const hooksDir = path.join(targetDir, 'hooks');
  if (fs.existsSync(hooksDir)) {
    const gsdHooks = ['gsd-statusline.js', 'gsd-check-update.js', 'gsd-check-update.sh', 'gsd-context-monitor.js'];
    let hookCount = 0;
    for (const hook of gsdHooks) {
      const hookPath = path.join(hooksDir, hook);
      if (fs.existsSync(hookPath)) {
        fs.unlinkSync(hookPath);
        hookCount++;
      }
    }
    if (hookCount > 0) {
      removedCount++;
      console.log(`  ${green}✓${reset} Removed ${hookCount} GSD hooks`);
    }
  }

  // 5. Remove GSD package.json (CommonJS mode marker)
  const pkgJsonPath = path.join(targetDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    try {
      const content = fs.readFileSync(pkgJsonPath, 'utf8').trim();
      // Only remove if it's our minimal CommonJS marker
      if (content === '{"type":"commonjs"}') {
        fs.unlinkSync(pkgJsonPath);
        removedCount++;
        console.log(`  ${green}✓${reset} Removed GSD package.json`);
      }
    } catch (e) {
      // Ignore read errors
    }
  }

  // 6. Clean up settings.json (remove GSD hooks and statusline)
  const settingsPath = path.join(targetDir, 'settings.json');
  if (fs.existsSync(settingsPath)) {
    let settings = readSettings(settingsPath);
    let settingsModified = false;

    // Remove GSD statusline if it references our hook
    if (settings.statusLine && settings.statusLine.command &&
        settings.statusLine.command.includes('gsd-statusline')) {
      delete settings.statusLine;
      settingsModified = true;
      console.log(`  ${green}✓${reset} Removed GSD statusline from settings`);
    }

    // Remove GSD hooks from SessionStart
    if (settings.hooks && settings.hooks.SessionStart) {
      const before = settings.hooks.SessionStart.length;
      settings.hooks.SessionStart = settings.hooks.SessionStart.filter(entry => {
        if (entry.hooks && Array.isArray(entry.hooks)) {
          // Filter out GSD hooks
          const hasGsdHook = entry.hooks.some(h =>
            h.command && (h.command.includes('gsd-check-update') || h.command.includes('gsd-statusline'))
          );
          return !hasGsdHook;
        }
        return true;
      });
      if (settings.hooks.SessionStart.length < before) {
        settingsModified = true;
        console.log(`  ${green}✓${reset} Removed GSD hooks from settings`);
      }
      // Clean up empty array
      if (settings.hooks.SessionStart.length === 0) {
        delete settings.hooks.SessionStart;
      }
    }

    // Remove GSD hooks from PostToolUse
    if (settings.hooks && settings.hooks.PostToolUse) {
      const before = settings.hooks.PostToolUse.length;
      settings.hooks.PostToolUse = settings.hooks.PostToolUse.filter(entry => {
        if (entry.hooks && Array.isArray(entry.hooks)) {
          const hasGsdHook = entry.hooks.some(h =>
            h.command && h.command.includes('gsd-context-monitor')
          );
          return !hasGsdHook;
        }
        return true;
      });
      if (settings.hooks.PostToolUse.length < before) {
        settingsModified = true;
        console.log(`  ${green}✓${reset} Removed context monitor hook from settings`);
      }
      if (settings.hooks.PostToolUse.length === 0) {
        delete settings.hooks.PostToolUse;
      }
    }

    // Clean up empty hooks object
    if (settings.hooks && Object.keys(settings.hooks).length === 0) {
      delete settings.hooks;
    }

    if (settingsModified) {
      writeSettings(settingsPath, settings);
      removedCount++;
    }
  }

  // 6. For OpenCode, clean up permissions from opencode.json
  if (isOpencode) {
    // For local uninstalls, clean up ./.opencode/opencode.json
    // For global uninstalls, clean up ~/.config/opencode/opencode.json
    const opencodeConfigDir = isGlobal
      ? getOpencodeGlobalDir()
      : path.join(process.cwd(), '.opencode');
    const configPath = path.join(opencodeConfigDir, 'opencode.json');
    if (fs.existsSync(configPath)) {
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        let modified = false;

        // Remove GSD permission entries
        if (config.permission) {
          for (const permType of ['read', 'external_directory']) {
            if (config.permission[permType]) {
              const keys = Object.keys(config.permission[permType]);
              for (const key of keys) {
                if (key.includes('get-shit-done')) {
                  delete config.permission[permType][key];
                  modified = true;
                }
              }
              // Clean up empty objects
              if (Object.keys(config.permission[permType]).length === 0) {
                delete config.permission[permType];
              }
            }
          }
          if (Object.keys(config.permission).length === 0) {
            delete config.permission;
          }
        }

        if (modified) {
          fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
          removedCount++;
          console.log(`  ${green}✓${reset} Removed GSD permissions from opencode.json`);
        }
      } catch (e) {
        // Ignore JSON parse errors
      }
    }
  }

  if (removedCount === 0) {
    console.log(`  ${yellow}⚠${reset} No GSD files found to remove.`);
  }

  console.log(`
  ${green}Done!${reset} GSD has been uninstalled from ${runtimeLabel}.
  Your other files and settings have been preserved.
`);
}

/**
 * Parse JSONC (JSON with Comments) by stripping comments and trailing commas.
 * OpenCode supports JSONC format via jsonc-parser, so users may have comments.
 * This is a lightweight inline parser to avoid adding dependencies.
 */
function parseJsonc(content) {
  // Strip BOM if present
  if (content.charCodeAt(0) === 0xFEFF) {
    content = content.slice(1);
  }

  // Remove single-line and block comments while preserving strings
  let result = '';
  let inString = false;
  let i = 0;
  while (i < content.length) {
    const char = content[i];
    const next = content[i + 1];

    if (inString) {
      result += char;
      // Handle escape sequences
      if (char === '\\' && i + 1 < content.length) {
        result += next;
        i += 2;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      i++;
    } else {
      if (char === '"') {
        inString = true;
        result += char;
        i++;
      } else if (char === '/' && next === '/') {
        // Skip single-line comment until end of line
        while (i < content.length && content[i] !== '\n') {
          i++;
        }
      } else if (char === '/' && next === '*') {
        // Skip block comment
        i += 2;
        while (i < content.length - 1 && !(content[i] === '*' && content[i + 1] === '/')) {
          i++;
        }
        i += 2; // Skip closing */
      } else {
        result += char;
        i++;
      }
    }
  }

  // Remove trailing commas before } or ]
  result = result.replace(/,(\s*[}\]])/g, '$1');

  return JSON.parse(result);
}

/**
 * Configure OpenCode permissions to allow reading GSD reference docs
 * This prevents permission prompts when GSD accesses the get-shit-done directory
 * @param {boolean} isGlobal - Whether this is a global or local install
 */
function configureOpencodePermissions(isGlobal = true) {
  // For local installs, use ./.opencode/opencode.json
  // For global installs, use ~/.config/opencode/opencode.json
  const opencodeConfigDir = isGlobal
    ? getOpencodeGlobalDir()
    : path.join(process.cwd(), '.opencode');
  const configPath = path.join(opencodeConfigDir, 'opencode.json');

  // Ensure config directory exists
  fs.mkdirSync(opencodeConfigDir, { recursive: true });

  // Read existing config or create empty object
  let config = {};
  if (fs.existsSync(configPath)) {
    try {
      const content = fs.readFileSync(configPath, 'utf8');
      config = parseJsonc(content);
    } catch (e) {
      // Cannot parse - DO NOT overwrite user's config
      console.log(`  ${yellow}⚠${reset} Could not parse opencode.json - skipping permission config`);
      console.log(`    ${dim}Reason: ${e.message}${reset}`);
      console.log(`    ${dim}Your config was NOT modified. Fix the syntax manually if needed.${reset}`);
      return;
    }
  }

  // Ensure permission structure exists
  if (!config.permission) {
    config.permission = {};
  }

  // Build the GSD path using the actual config directory
  // Use ~ shorthand if it's in the default location, otherwise use full path
  const defaultConfigDir = path.join(os.homedir(), '.config', 'opencode');
  const gsdPath = opencodeConfigDir === defaultConfigDir
    ? '~/.config/opencode/get-shit-done/*'
    : `${opencodeConfigDir.replace(/\\/g, '/')}/get-shit-done/*`;
  
  let modified = false;

  // Configure read permission
  if (!config.permission.read || typeof config.permission.read !== 'object') {
    config.permission.read = {};
  }
  if (config.permission.read[gsdPath] !== 'allow') {
    config.permission.read[gsdPath] = 'allow';
    modified = true;
  }

  // Configure external_directory permission (the safety guard for paths outside project)
  if (!config.permission.external_directory || typeof config.permission.external_directory !== 'object') {
    config.permission.external_directory = {};
  }
  if (config.permission.external_directory[gsdPath] !== 'allow') {
    config.permission.external_directory[gsdPath] = 'allow';
    modified = true;
  }

  if (!modified) {
    return; // Already configured
  }

  // Write config back
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');
  console.log(`  ${green}✓${reset} Configured read permission for GSD docs`);
}

/**
 * Verify a directory exists and contains files
 */
function verifyInstalled(dirPath, description) {
  if (!fs.existsSync(dirPath)) {
    console.error(`  ${yellow}✗${reset} Failed to install ${description}: directory not created`);
    return false;
  }
  try {
    const entries = fs.readdirSync(dirPath);
    if (entries.length === 0) {
      console.error(`  ${yellow}✗${reset} Failed to install ${description}: directory is empty`);
      return false;
    }
  } catch (e) {
    console.error(`  ${yellow}✗${reset} Failed to install ${description}: ${e.message}`);
    return false;
  }
  return true;
}

/**
 * Verify a file exists
 */
function verifyFileInstalled(filePath, description) {
  if (!fs.existsSync(filePath)) {
    console.error(`  ${yellow}✗${reset} Failed to install ${description}: file not created`);
    return false;
  }
  return true;
}

/**
 * Install to the specified directory for a specific runtime
 * @param {boolean} isGlobal - Whether to install globally or locally
 * @param {string} runtime - Target runtime ('claude', 'opencode', 'gemini', 'codex')
 */

// ──────────────────────────────────────────────────────
// Local Patch Persistence
// ──────────────────────────────────────────────────────

const PATCHES_DIR_NAME = 'gsd-local-patches';
const MANIFEST_NAME = 'gsd-file-manifest.json';

/**
 * Compute SHA256 hash of file contents
 */
function fileHash(filePath) {
  const content = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(content).digest('hex');
}

/**
 * Recursively collect all files in dir with their hashes
 */
function generateManifest(dir, baseDir) {
  if (!baseDir) baseDir = dir;
  const manifest = {};
  if (!fs.existsSync(dir)) return manifest;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      Object.assign(manifest, generateManifest(fullPath, baseDir));
    } else {
      manifest[relPath] = fileHash(fullPath);
    }
  }
  return manifest;
}

/**
 * Write file manifest after installation for future modification detection
 */
function writeManifest(configDir, runtime = 'claude', contentBaseDir = null) {
  if (!contentBaseDir) contentBaseDir = configDir;
  const isOpencode = runtime === 'opencode';
  const isCodex = runtime === 'codex';
  const isCline = runtime === 'cline';
  const gsdDir = path.join(contentBaseDir, 'get-shit-done');
  const commandsDir = path.join(configDir, 'commands', 'gsd');
  const opencodeCommandDir = path.join(configDir, 'command');
  const codexSkillsDir = path.join(configDir, 'skills');
  const agentsDir = path.join(configDir, 'agents');
  const manifest = { version: pkg.version, timestamp: new Date().toISOString(), files: {} };

  const gsdHashes = generateManifest(gsdDir);
  for (const [rel, hash] of Object.entries(gsdHashes)) {
    manifest.files['get-shit-done/' + rel] = hash;
  }
  if (!isOpencode && !isCodex && !isCline && fs.existsSync(commandsDir)) {
    const cmdHashes = generateManifest(commandsDir);
    for (const [rel, hash] of Object.entries(cmdHashes)) {
      manifest.files['commands/gsd/' + rel] = hash;
    }
  }
  if (isOpencode && fs.existsSync(opencodeCommandDir)) {
    for (const file of fs.readdirSync(opencodeCommandDir)) {
      if (file.startsWith('gsd-') && file.endsWith('.md')) {
        manifest.files['command/' + file] = fileHash(path.join(opencodeCommandDir, file));
      }
    }
  }
  if (isCodex && fs.existsSync(codexSkillsDir)) {
    for (const skillName of listCodexSkillNames(codexSkillsDir)) {
      const skillRoot = path.join(codexSkillsDir, skillName);
      const skillHashes = generateManifest(skillRoot);
      for (const [rel, hash] of Object.entries(skillHashes)) {
        manifest.files[`skills/${skillName}/${rel}`] = hash;
      }
    }
  }
  if (isCline) {
    // Cline workflows go to Workflows/ (global) or workflows/ (local)
    // Detect which one was used by checking which exists
    const wDirName = fs.existsSync(path.join(configDir, 'Workflows')) ? 'Workflows' : 'workflows';
    const wPath = path.join(configDir, wDirName);
    if (fs.existsSync(wPath)) {
      for (const file of fs.readdirSync(wPath)) {
        if (file.startsWith('gsd-') && file.endsWith('.md')) {
          manifest.files[`${wDirName}/` + file] = fileHash(path.join(wPath, file));
        }
      }
    }
  }
  if (!isCline && fs.existsSync(agentsDir)) {
    for (const file of fs.readdirSync(agentsDir)) {
      if (file.startsWith('gsd-') && file.endsWith('.md')) {
        manifest.files['agents/' + file] = fileHash(path.join(agentsDir, file));
      }
    }
  }

  // Write manifest alongside content (contentBaseDir for Cline local, configDir otherwise)
  fs.mkdirSync(contentBaseDir, { recursive: true });
  fs.writeFileSync(path.join(contentBaseDir, MANIFEST_NAME), JSON.stringify(manifest, null, 2));
  return manifest;
}

/**
 * Detect user-modified GSD files by comparing against install manifest.
 * Backs up modified files to gsd-local-patches/ for reapply after update.
 */
function saveLocalPatches(configDir) {
  const manifestPath = path.join(configDir, MANIFEST_NAME);
  if (!fs.existsSync(manifestPath)) return [];

  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { return []; }

  const patchesDir = path.join(configDir, PATCHES_DIR_NAME);
  const modified = [];

  for (const [relPath, originalHash] of Object.entries(manifest.files || {})) {
    const fullPath = path.join(configDir, relPath);
    if (!fs.existsSync(fullPath)) continue;
    const currentHash = fileHash(fullPath);
    if (currentHash !== originalHash) {
      const backupPath = path.join(patchesDir, relPath);
      fs.mkdirSync(path.dirname(backupPath), { recursive: true });
      fs.copyFileSync(fullPath, backupPath);
      modified.push(relPath);
    }
  }

  if (modified.length > 0) {
    const meta = {
      backed_up_at: new Date().toISOString(),
      from_version: manifest.version,
      files: modified
    };
    fs.writeFileSync(path.join(patchesDir, 'backup-meta.json'), JSON.stringify(meta, null, 2));
    console.log('  ' + yellow + 'i' + reset + '  Found ' + modified.length + ' locally modified GSD file(s) — backed up to ' + PATCHES_DIR_NAME + '/');
    for (const f of modified) {
      console.log('     ' + dim + f + reset);
    }
  }
  return modified;
}

/**
 * After install, report backed-up patches for user to reapply.
 */
function reportLocalPatches(configDir, runtime = 'claude') {
  const patchesDir = path.join(configDir, PATCHES_DIR_NAME);
  const metaPath = path.join(patchesDir, 'backup-meta.json');
  if (!fs.existsSync(metaPath)) return [];

  let meta;
  try { meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')); } catch { return []; }

  if (meta.files && meta.files.length > 0) {
    const reapplyCommand = runtime === 'opencode' || runtime === 'cline'
      ? '/gsd-reapply-patches'
      : runtime === 'codex'
        ? '$gsd-reapply-patches'
        : '/gsd:reapply-patches';
    console.log('');
    console.log('  ' + yellow + 'Local patches detected' + reset + ' (from v' + meta.from_version + '):');
    for (const f of meta.files) {
      console.log('     ' + cyan + f + reset);
    }
    console.log('');
    console.log('  Your modifications are saved in ' + cyan + PATCHES_DIR_NAME + '/' + reset);
    console.log('  Run ' + cyan + reapplyCommand + reset + ' to merge them into the new version.');
    console.log('  Or manually compare and merge the files.');
    console.log('');
  }
  return meta.files || [];
}

function install(isGlobal, runtime = 'claude') {
  const isOpencode = runtime === 'opencode';
  const isGemini = runtime === 'gemini';
  const isCodex = runtime === 'codex';
  const isCline = runtime === 'cline';
  const dirName = getDirName(runtime);
  const src = path.join(__dirname, '..');

  // Get the target directory based on runtime and install type
  const targetDir = isGlobal
    ? getGlobalDir(runtime, explicitConfigDir)
    : path.join(process.cwd(), dirName);

  const locationLabel = isGlobal
    ? targetDir.replace(os.homedir(), '~')
    : targetDir.replace(process.cwd(), '.');

  // For Cline local: content (get-shit-done/) goes to .gsd/ at project root,
  // outside .clinerules/, to prevent Cline from auto-loading all GSD workflow
  // files as persistent rules context (causes 240K+ token overflow on every chat).
  const contentBaseDir = (isCline && !isGlobal)
    ? path.join(process.cwd(), '.gsd')
    : targetDir;

  // Path prefix for file references in markdown content
  // For global installs: use full path
  // For local installs: use relative (.gsd/ for Cline to match contentBaseDir)
  const pathPrefix = isGlobal
    ? `${targetDir.replace(/\\/g, '/')}/`
    : isCline
      ? '.gsd/'
      : `./${dirName}/`;

  let runtimeLabel = 'Claude Code';
  if (isOpencode) runtimeLabel = 'OpenCode';
  if (isGemini) runtimeLabel = 'Gemini';
  if (isCodex) runtimeLabel = 'Codex';
  if (isCline) runtimeLabel = 'Cline';

  console.log(`  Installing for ${cyan}${runtimeLabel}${reset} to ${cyan}${locationLabel}${reset}\n`);

  // Track installation failures
  const failures = [];

  // Save any locally modified GSD files before they get wiped
  saveLocalPatches(contentBaseDir);

  // Clean up orphaned files from previous versions
  cleanupOrphanedFiles(targetDir);

  // Cline local: migrate get-shit-done/ from .clinerules/ → .gsd/ (one-time migration)
  // Previous versions put it inside .clinerules/, causing Cline to auto-load all files as rules.
  if (isCline && !isGlobal) {
    const oldGsdDir = path.join(targetDir, 'get-shit-done');
    if (fs.existsSync(oldGsdDir)) {
      fs.rmSync(oldGsdDir, { recursive: true });
      console.log(`  ${green}✓${reset} Migrated get-shit-done/ from .clinerules/ → .gsd/`);
    }
    // Remove old manifest from .clinerules/ (now lives in .gsd/)
    const oldManifest = path.join(targetDir, MANIFEST_NAME);
    if (fs.existsSync(oldManifest)) {
      fs.unlinkSync(oldManifest);
    }
  }

  // OpenCode uses command/ (flat), Codex uses skills/, Cline uses Workflows/, Claude/Gemini use commands/gsd/
  if (isOpencode) {
    // OpenCode: flat structure in command/ directory
    const commandDir = path.join(targetDir, 'command');
    fs.mkdirSync(commandDir, { recursive: true });

    // Copy commands/gsd/*.md as command/gsd-*.md (flatten structure)
    const gsdSrc = path.join(src, 'commands', 'gsd');
    copyFlattenedCommands(gsdSrc, commandDir, 'gsd', pathPrefix, runtime);
    if (verifyInstalled(commandDir, 'command/gsd-*')) {
      const count = fs.readdirSync(commandDir).filter(f => f.startsWith('gsd-')).length;
      console.log(`  ${green}✓${reset} Installed ${count} commands to command/`);
    } else {
      failures.push('command/gsd-*');
    }
  } else if (isCline) {
    // Cline: flat structure in Workflows/ (global) or workflows/ (local)
    const workflowsDir = isGlobal
      ? path.join(targetDir, 'Workflows')
      : path.join(targetDir, 'workflows');
    fs.mkdirSync(workflowsDir, { recursive: true });

    const gsdSrc = path.join(src, 'commands', 'gsd');
    copyFlattenedCommands(gsdSrc, workflowsDir, 'gsd', pathPrefix, runtime);
    const wDirLabel = isGlobal ? 'Workflows' : 'workflows';
    if (verifyInstalled(workflowsDir, `${wDirLabel}/gsd-*`)) {
      const count = fs.readdirSync(workflowsDir).filter(f => f.startsWith('gsd-')).length;
      console.log(`  ${green}✓${reset} Installed ${count} workflows to ${wDirLabel}/`);
    } else {
      failures.push(`${wDirLabel}/gsd-*`);
    }
  } else if (isCodex) {
    const skillsDir = path.join(targetDir, 'skills');
    const gsdSrc = path.join(src, 'commands', 'gsd');
    copyCommandsAsCodexSkills(gsdSrc, skillsDir, 'gsd', pathPrefix, runtime);
    const installedSkillNames = listCodexSkillNames(skillsDir);
    if (installedSkillNames.length > 0) {
      console.log(`  ${green}✓${reset} Installed ${installedSkillNames.length} skills to skills/`);
    } else {
      failures.push('skills/gsd-*');
    }
  } else {
    // Claude Code & Gemini: nested structure in commands/ directory
    const commandsDir = path.join(targetDir, 'commands');
    fs.mkdirSync(commandsDir, { recursive: true });
    
    const gsdSrc = path.join(src, 'commands', 'gsd');
    const gsdDest = path.join(commandsDir, 'gsd');
    copyWithPathReplacement(gsdSrc, gsdDest, pathPrefix, runtime, true);
    if (verifyInstalled(gsdDest, 'commands/gsd')) {
      console.log(`  ${green}✓${reset} Installed commands/gsd`);
    } else {
      failures.push('commands/gsd');
    }
  }

  // Copy get-shit-done skill with path replacement
  const skillSrc = path.join(src, 'get-shit-done');
  const skillDest = path.join(contentBaseDir, 'get-shit-done');
  copyWithPathReplacement(skillSrc, skillDest, pathPrefix, runtime);
  if (verifyInstalled(skillDest, 'get-shit-done')) {
    console.log(`  ${green}✓${reset} Installed get-shit-done`);
  } else {
    failures.push('get-shit-done');
  }

  // Copy agents to agents directory (Cline has no equivalent agent system — skip)
  const agentsSrc = path.join(src, 'agents');
  if (!isCline && fs.existsSync(agentsSrc)) {
    const agentsDest = path.join(targetDir, 'agents');
    fs.mkdirSync(agentsDest, { recursive: true });

    // Remove old GSD agents (gsd-*.md) before copying new ones
    if (fs.existsSync(agentsDest)) {
      for (const file of fs.readdirSync(agentsDest)) {
        if (file.startsWith('gsd-') && file.endsWith('.md')) {
          fs.unlinkSync(path.join(agentsDest, file));
        }
      }
    }

    // Copy new agents
    const agentEntries = fs.readdirSync(agentsSrc, { withFileTypes: true });
    for (const entry of agentEntries) {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        let content = fs.readFileSync(path.join(agentsSrc, entry.name), 'utf8');
        // Always replace ~/.claude/ as it is the source of truth in the repo
        const dirRegex = /~\/\.claude\//g;
        content = content.replace(dirRegex, pathPrefix);
        content = processAttribution(content, getCommitAttribution(runtime));
        // Convert frontmatter for runtime compatibility
        if (isOpencode) {
          content = convertClaudeToOpencodeFrontmatter(content);
        } else if (isGemini) {
          content = convertClaudeToGeminiAgent(content);
        } else if (isCodex) {
          content = convertClaudeToCodexMarkdown(content);
        }
        fs.writeFileSync(path.join(agentsDest, entry.name), content);
      }
    }
    if (verifyInstalled(agentsDest, 'agents')) {
      console.log(`  ${green}✓${reset} Installed agents`);
    } else {
      failures.push('agents');
    }
  }

  // Copy CHANGELOG.md
  const changelogSrc = path.join(src, 'CHANGELOG.md');
  const changelogDest = path.join(contentBaseDir, 'get-shit-done', 'CHANGELOG.md');
  if (fs.existsSync(changelogSrc)) {
    fs.copyFileSync(changelogSrc, changelogDest);
    if (verifyFileInstalled(changelogDest, 'CHANGELOG.md')) {
      console.log(`  ${green}✓${reset} Installed CHANGELOG.md`);
    } else {
      failures.push('CHANGELOG.md');
    }
  }

  // Write VERSION file
  const versionDest = path.join(contentBaseDir, 'get-shit-done', 'VERSION');
  fs.writeFileSync(versionDest, pkg.version);
  if (verifyFileInstalled(versionDest, 'VERSION')) {
    console.log(`  ${green}✓${reset} Wrote VERSION (${pkg.version})`);
  } else {
    failures.push('VERSION');
  }

  if (!isCodex && !isCline) {
    // Write package.json to force CommonJS mode for GSD scripts
    // Prevents "require is not defined" errors when project has "type": "module"
    // Node.js walks up looking for package.json - this stops inheritance from project
    const pkgJsonDest = path.join(targetDir, 'package.json');
    fs.writeFileSync(pkgJsonDest, '{"type":"commonjs"}\n');
    console.log(`  ${green}✓${reset} Wrote package.json (CommonJS mode)`);

    // Copy hooks from dist/ (bundled with dependencies)
    // Template paths for the target runtime (replaces '.claude' with correct config dir)
    const hooksSrc = path.join(src, 'hooks', 'dist');
    if (fs.existsSync(hooksSrc)) {
      const hooksDest = path.join(targetDir, 'hooks');
      fs.mkdirSync(hooksDest, { recursive: true });
      const hookEntries = fs.readdirSync(hooksSrc);
      const configDirReplacement = getConfigDirFromHome(runtime, isGlobal);
      for (const entry of hookEntries) {
        const srcFile = path.join(hooksSrc, entry);
        if (fs.statSync(srcFile).isFile()) {
          const destFile = path.join(hooksDest, entry);
          // Template .js files to replace '.claude' with runtime-specific config dir
          if (entry.endsWith('.js')) {
            let content = fs.readFileSync(srcFile, 'utf8');
            content = content.replace(/'\.claude'/g, configDirReplacement);
            fs.writeFileSync(destFile, content);
          } else {
            fs.copyFileSync(srcFile, destFile);
          }
        }
      }
      if (verifyInstalled(hooksDest, 'hooks')) {
        console.log(`  ${green}✓${reset} Installed hooks (bundled)`);
      } else {
        failures.push('hooks');
      }
    }
  }

  if (failures.length > 0) {
    console.error(`\n  ${yellow}Installation incomplete!${reset} Failed: ${failures.join(', ')}`);
    process.exit(1);
  }

  // Write file manifest for future modification detection
  writeManifest(targetDir, runtime, contentBaseDir);
  console.log(`  ${green}✓${reset} Wrote file manifest (${MANIFEST_NAME})`);

  // Report any backed-up local patches
  reportLocalPatches(contentBaseDir, runtime);

  if (isCodex || isCline) {
    return { settingsPath: null, settings: null, statuslineCommand: null, runtime };
  }

  // Configure statusline and hooks in settings.json
  // Gemini shares same hook system as Claude Code for now
  const settingsPath = path.join(targetDir, 'settings.json');
  const settings = cleanupOrphanedHooks(readSettings(settingsPath));
  const statuslineCommand = isGlobal
    ? buildHookCommand(targetDir, 'gsd-statusline.js')
    : 'node ' + dirName + '/hooks/gsd-statusline.js';
  const updateCheckCommand = isGlobal
    ? buildHookCommand(targetDir, 'gsd-check-update.js')
    : 'node ' + dirName + '/hooks/gsd-check-update.js';
  const contextMonitorCommand = isGlobal
    ? buildHookCommand(targetDir, 'gsd-context-monitor.js')
    : 'node ' + dirName + '/hooks/gsd-context-monitor.js';

  // Enable experimental agents for Gemini CLI (required for custom sub-agents)
  if (isGemini) {
    if (!settings.experimental) {
      settings.experimental = {};
    }
    if (!settings.experimental.enableAgents) {
      settings.experimental.enableAgents = true;
      console.log(`  ${green}✓${reset} Enabled experimental agents`);
    }
  }

  // Configure SessionStart hook for update checking (skip for opencode)
  if (!isOpencode) {
    if (!settings.hooks) {
      settings.hooks = {};
    }
    if (!settings.hooks.SessionStart) {
      settings.hooks.SessionStart = [];
    }

    const hasGsdUpdateHook = settings.hooks.SessionStart.some(entry =>
      entry.hooks && entry.hooks.some(h => h.command && h.command.includes('gsd-check-update'))
    );

    if (!hasGsdUpdateHook) {
      settings.hooks.SessionStart.push({
        hooks: [
          {
            type: 'command',
            command: updateCheckCommand
          }
        ]
      });
      console.log(`  ${green}✓${reset} Configured update check hook`);
    }

    // Configure PostToolUse hook for context window monitoring
    if (!settings.hooks.PostToolUse) {
      settings.hooks.PostToolUse = [];
    }

    const hasContextMonitorHook = settings.hooks.PostToolUse.some(entry =>
      entry.hooks && entry.hooks.some(h => h.command && h.command.includes('gsd-context-monitor'))
    );

    if (!hasContextMonitorHook) {
      settings.hooks.PostToolUse.push({
        hooks: [
          {
            type: 'command',
            command: contextMonitorCommand
          }
        ]
      });
      console.log(`  ${green}✓${reset} Configured context window monitor hook`);
    }
  }

  return { settingsPath, settings, statuslineCommand, runtime };
}

/**
 * Apply statusline config, then print completion message
 */
function finishInstall(settingsPath, settings, statuslineCommand, shouldInstallStatusline, runtime = 'claude', isGlobal = true) {
  const isOpencode = runtime === 'opencode';
  const isCodex = runtime === 'codex';
  const isCline = runtime === 'cline';

  if (shouldInstallStatusline && !isOpencode && !isCodex && !isCline) {
    settings.statusLine = {
      type: 'command',
      command: statuslineCommand
    };
    console.log(`  ${green}✓${reset} Configured statusline`);
  }

  // Write settings when runtime supports settings.json
  if (!isCodex && !isCline) {
    writeSettings(settingsPath, settings);
  }

  // Configure OpenCode permissions
  if (isOpencode) {
    configureOpencodePermissions(isGlobal);
  }

  let program = 'Claude Code';
  if (runtime === 'opencode') program = 'OpenCode';
  if (runtime === 'gemini') program = 'Gemini';
  if (runtime === 'codex') program = 'Codex';
  if (runtime === 'cline') program = 'Cline';

  let command = '/gsd:new-project';
  if (runtime === 'opencode') command = '/gsd-new-project';
  if (runtime === 'codex') command = '$gsd-new-project';
  if (runtime === 'cline') command = '/gsd-new-project';
  console.log(`
  ${green}Done!${reset} Open a blank directory in ${program} and run ${cyan}${command}${reset}.

  ${cyan}Join the community:${reset} https://discord.gg/gsd
`);
}

/**
 * Handle statusline configuration with optional prompt
 */
function handleStatusline(settings, isInteractive, callback) {
  const hasExisting = settings.statusLine != null;

  if (!hasExisting) {
    callback(true);
    return;
  }

  if (forceStatusline) {
    callback(true);
    return;
  }

  if (!isInteractive) {
    console.log(`  ${yellow}⚠${reset} Skipping statusline (already configured)`);
    console.log(`    Use ${cyan}--force-statusline${reset} to replace\n`);
    callback(false);
    return;
  }

  const existingCmd = settings.statusLine.command || settings.statusLine.url || '(custom)';

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  console.log(`
  ${yellow}⚠${reset} Existing statusline detected\n
  Your current statusline:
    ${dim}command: ${existingCmd}${reset}

  GSD includes a statusline showing:
    • Model name
    • Current task (from todo list)
    • Context window usage (color-coded)

  ${cyan}1${reset}) Keep existing
  ${cyan}2${reset}) Replace with GSD statusline
`);

  rl.question(`  Choice ${dim}[1]${reset}: `, (answer) => {
    rl.close();
    const choice = answer.trim() || '1';
    callback(choice === '2');
  });
}

/**
 * Prompt for runtime selection
 */
function promptRuntime(callback) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let answered = false;

  rl.on('close', () => {
    if (!answered) {
      answered = true;
      console.log(`\n  ${yellow}Installation cancelled${reset}\n`);
      process.exit(0);
    }
  });

  console.log(`  ${yellow}Which runtime(s) would you like to install for?${reset}\n\n  ${cyan}1${reset}) Claude Code ${dim}(~/.claude)${reset}
  ${cyan}2${reset}) OpenCode    ${dim}(~/.config/opencode)${reset} - open source, free models
  ${cyan}3${reset}) Gemini      ${dim}(~/.gemini)${reset}
  ${cyan}4${reset}) Codex       ${dim}(~/.codex)${reset}
  ${cyan}5${reset}) Cline       ${dim}(~/Documents/Cline)${reset}
  ${cyan}6${reset}) All
`);

  rl.question(`  Choice ${dim}[1]${reset}: `, (answer) => {
    answered = true;
    rl.close();
    const choice = answer.trim() || '1';
    if (choice === '6') {
      callback(['claude', 'opencode', 'gemini', 'codex', 'cline']);
    } else if (choice === '5') {
      callback(['cline']);
    } else if (choice === '4') {
      callback(['codex']);
    } else if (choice === '3') {
      callback(['gemini']);
    } else if (choice === '2') {
      callback(['opencode']);
    } else {
      callback(['claude']);
    }
  });
}

/**
 * Prompt for install location
 */
function promptLocation(runtimes) {
  if (!process.stdin.isTTY) {
    console.log(`  ${yellow}Non-interactive terminal detected, defaulting to global install${reset}\n`);
    installAllRuntimes(runtimes, true, false);
    return;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  let answered = false;

  rl.on('close', () => {
    if (!answered) {
      answered = true;
      console.log(`\n  ${yellow}Installation cancelled${reset}\n`);
      process.exit(0);
    }
  });

  const pathExamples = runtimes.map(r => {
    const globalPath = getGlobalDir(r, explicitConfigDir);
    return globalPath.replace(os.homedir(), '~');
  }).join(', ');

  const localExamples = runtimes.map(r => `./${getDirName(r)}`).join(', ');

  console.log(`  ${yellow}Where would you like to install?${reset}\n\n  ${cyan}1${reset}) Global ${dim}(${pathExamples})${reset} - available in all projects
  ${cyan}2${reset}) Local  ${dim}(${localExamples})${reset} - this project only
`);

  rl.question(`  Choice ${dim}[1]${reset}: `, (answer) => {
    answered = true;
    rl.close();
    const choice = answer.trim() || '1';
    const isGlobal = choice !== '2';
    installAllRuntimes(runtimes, isGlobal, true);
  });
}

/**
 * Install GSD for all selected runtimes
 */
function installAllRuntimes(runtimes, isGlobal, isInteractive) {
  const results = [];

  for (const runtime of runtimes) {
    const result = install(isGlobal, runtime);
    results.push(result);
  }

  const statuslineRuntimes = ['claude', 'gemini']; // Cline/Codex/OpenCode have no statusline
  const primaryStatuslineResult = results.find(r => statuslineRuntimes.includes(r.runtime));

  const finalize = (shouldInstallStatusline) => {
    for (const result of results) {
      const useStatusline = statuslineRuntimes.includes(result.runtime) && shouldInstallStatusline;
      finishInstall(
        result.settingsPath,
        result.settings,
        result.statuslineCommand,
        useStatusline,
        result.runtime,
        isGlobal
      );
    }
  };

  if (primaryStatuslineResult) {
    handleStatusline(primaryStatuslineResult.settings, isInteractive, finalize);
  } else {
    finalize(false);
  }
}

// Main logic
if (hasGlobal && hasLocal) {
  console.error(`  ${yellow}Cannot specify both --global and --local${reset}`);
  process.exit(1);
} else if (explicitConfigDir && hasLocal) {
  console.error(`  ${yellow}Cannot use --config-dir with --local${reset}`);
  process.exit(1);
} else if (hasUninstall) {
  if (!hasGlobal && !hasLocal) {
    console.error(`  ${yellow}--uninstall requires --global or --local${reset}`);
    process.exit(1);
  }
  const runtimes = selectedRuntimes.length > 0 ? selectedRuntimes : ['claude'];
  for (const runtime of runtimes) {
    uninstall(hasGlobal, runtime);
  }
} else if (selectedRuntimes.length > 0) {
  if (!hasGlobal && !hasLocal) {
    promptLocation(selectedRuntimes);
  } else {
    installAllRuntimes(selectedRuntimes, hasGlobal, false);
  }
} else if (hasGlobal || hasLocal) {
  // Default to Claude if no runtime specified but location is
  installAllRuntimes(['claude'], hasGlobal, false);
} else {
  // Interactive
  if (!process.stdin.isTTY) {
    console.log(`  ${yellow}Non-interactive terminal detected, defaulting to Claude Code global install${reset}\n`);
    installAllRuntimes(['claude'], true, false);
  } else {
    promptRuntime((runtimes) => {
      promptLocation(runtimes);
    });
  }
}
