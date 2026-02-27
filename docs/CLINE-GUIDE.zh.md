# GSD for Cline — 使用指南

GSD（Get Shit Done）將規格驅動、context 工程化的開發工作流程帶到 [Cline](https://github.com/cline/cline)——VS Code 的 AI 程式設計助理。

---

## 目錄

- [安裝](#安裝)
- [在 Cline 中的運作方式](#在-cline-中的運作方式)
- [命令參考](#命令參考)
- [工作流程](#工作流程)
- [與 Claude Code 版本的差異](#與-claude-code-版本的差異)
- [疑難排解](#疑難排解)

---

## 安裝

```bash
npx get-shit-done-cc --cline --global
```

或使用互動式安裝：

```bash
npx get-shit-done-cc
# 選擇選項 5（Cline），再選擇全局或本地安裝
```

### 安裝後的目錄結構

| 路徑 | 內容 |
|------|------|
| `~/Documents/Cline/Workflows/` | GSD workflow 檔案（`gsd-*.md`） |
| `~/Documents/Cline/get-shit-done/` | GSD 參考文件 |

### 本地安裝（僅限當前專案）

```bash
npx get-shit-done-cc --cline --local
```

安裝到當前專案。參考文件放在 `.gsd/`（不在 `.clinerules/` 內），以防止 Cline 在每次對話時自動將其載入為持久規則：

| 路徑 | 內容 |
|------|------|
| `.clinerules/workflows/` | GSD workflow 檔案（`gsd-*.md`） |
| `.gsd/get-shit-done/` | GSD 參考文件 |

### 卸載

```bash
# 全局卸載
npx get-shit-done-cc --cline --global --uninstall

# 本地卸載（當前專案）
npx get-shit-done-cc --cline --local --uninstall
```

---

## 在 Cline 中的運作方式

### 呼叫命令

Cline 的 workflow 以 `/` 前綴加上檔案名稱（不含 `.md`）來呼叫。

GSD 使用扁平的 `gsd-` 命名格式：

| Claude Code | Cline |
|-------------|-------|
| `/gsd:new-project` | `/gsd-new-project` |
| `/gsd:plan-phase 2` | `/gsd-plan-phase 2` |
| `/gsd:execute-phase 1` | `/gsd-execute-phase 1` |
| `/gsd:help` | `/gsd-help` |

在 Cline 聊天框輸入 `/gsd-` 可透過自動補全查看所有可用的 workflow。

### Workflow 檔案位置

全局安裝後，workflow 儲存於：

```
~/Documents/Cline/
├── Workflows/
│   ├── gsd-new-project.md
│   ├── gsd-plan-phase.md
│   ├── gsd-execute-phase.md
│   └── ...（所有 GSD 命令）
└── get-shit-done/
    ├── AGENTS.md
    ├── CHANGELOG.md
    └── ...（參考文件）
```

Cline 會自動將 `~/Documents/Cline/Workflows/` 中所有 `.md` 檔案識別為 slash command。

### 傳遞參數

在命令名稱後直接輸入參數即可：

```
/gsd-plan-phase 2
/gsd-execute-phase 1
/gsd-discuss-phase 3
/gsd-set-profile budget
/gsd-quick 幫我在設定頁面加上深色模式切換按鈕
```

---

## 命令參考

### 核心工作流程

| 命令 | 功能說明 |
|------|----------|
| `/gsd-new-project` | 完整初始化：問答 → 研究 → 需求 → 路線圖 |
| `/gsd-discuss-phase [N]` | 規劃前先確定實作決策 |
| `/gsd-plan-phase [N]` | 研究 + 規劃 + 驗證 |
| `/gsd-execute-phase <N>` | 執行所有計畫並在完成後驗證 |
| `/gsd-verify-work [N]` | 手動使用者驗收測試（UAT） |
| `/gsd-audit-milestone` | 驗證里程碑是否達成定義目標 |
| `/gsd-complete-milestone` | 封存里程碑、標記 release |
| `/gsd-new-milestone [名稱]` | 開始下一個版本週期 |

### 導航

| 命令 | 功能說明 |
|------|----------|
| `/gsd-progress` | 目前在哪？下一步是什麼？ |
| `/gsd-help` | 顯示所有命令 |
| `/gsd-update` | 更新 GSD 並預覽 changelog |
| `/gsd-join-discord` | 加入 GSD Discord 社群 |
| `/gsd-resume-work` | 從上次工作階段恢復 context |
| `/gsd-pause-work` | 中途停止時建立交接文件 |

### 棕地開發（既有程式碼庫）

| 命令 | 功能說明 |
|------|----------|
| `/gsd-map-codebase` | 在 new-project 前分析既有程式碼庫 |

### 階段管理

| 命令 | 功能說明 |
|------|----------|
| `/gsd-add-phase` | 在路線圖末尾新增階段 |
| `/gsd-insert-phase [N]` | 在階段之間插入緊急工作 |
| `/gsd-remove-phase [N]` | 移除未來階段並重新編號 |
| `/gsd-list-phase-assumptions [N]` | 預覽 Claude 的實作方向 |
| `/gsd-plan-milestone-gaps` | 為審計發現的缺口建立階段計畫 |

### 工具

| 命令 | 功能說明 |
|------|----------|
| `/gsd-settings` | 設定 model profile 和工作流程 agent |
| `/gsd-set-profile <profile>` | 切換 model profile（quality / balanced / budget） |
| `/gsd-add-todo [說明]` | 記錄待辦想法供後續處理 |
| `/gsd-check-todos` | 列出待辦事項 |
| `/gsd-debug [說明]` | 系統性除錯並保留狀態 |
| `/gsd-quick [說明]` | 以 GSD 保障執行臨時任務 |
| `/gsd-health [--repair]` | 驗證 `.planning/` 目錄完整性 |

---

## 工作流程

GSD 在 Cline 中的核心循環與 Claude Code 版本相同。從 `/gsd-new-project` 開始，依照提示進行。

### 1. 初始化專案

```
/gsd-new-project
```

GSD 詢問你的專案需求、研究相關領域、萃取需求、產出路線圖。你確認後才會開始寫程式碼。

**產出檔案：** `PROJECT.md`、`REQUIREMENTS.md`、`ROADMAP.md`、`STATE.md`

---

### 2. 討論階段（可選，但強烈建議）

```
/gsd-discuss-phase 1
```

確定這個階段的實作偏好——介面佈局選擇、API 慣例、錯誤處理風格等。產出的文件會直接餵入規劃步驟，讓結果更貼近你的想法。

**產出檔案：** `1-CONTEXT.md`

---

### 3. 規劃階段

```
/gsd-plan-phase 1
```

研究實作方案、建立原子化任務計畫，並在執行前對照需求進行驗證。

**產出檔案：** `1-RESEARCH.md`、`1-1-PLAN.md`、`1-2-PLAN.md`……

---

### 4. 執行階段

```
/gsd-execute-phase 1
```

執行所有計畫，每個任務完成後提交一個原子化的 git commit，最後驗證這個階段是否兌現了承諾。

**產出檔案：** `1-1-SUMMARY.md`、`1-VERIFICATION.md`

---

### 5. 驗收

```
/gsd-verify-work 1
```

逐一確認每項交付成果。若有問題，GSD 會自動診斷並建立修復計畫，可立即重新執行。

---

### 6. 循環直到里程碑完成

```
/gsd-discuss-phase 2
/gsd-plan-phase 2
/gsd-execute-phase 2
/gsd-verify-work 2
...
/gsd-complete-milestone
```

每個階段走完「討論 → 規劃 → 執行 → 驗收」循環。Context 保持乾淨，品質保持穩定。

---

## 與 Claude Code 版本的差異

### 運作相同的部分

- 所有 GSD 命令及其輸出（`.planning/` 目錄、`PROJECT.md`、`ROADMAP.md` 等）
- 完整工作流程：new-project → discuss → plan → execute → verify → complete-milestone
- Git 整合（每個任務獨立的原子化 commit）
- 透過 `/gsd-settings` 和 `.planning/config.json` 進行設定
- Quick mode 處理臨時任務

### 不同之處

| 功能 | Claude Code | Cline |
|------|-------------|-------|
| 命令前綴 | `/gsd:new-project` | `/gsd-new-project` |
| 全局安裝位置 | `~/.claude/commands/gsd/` | `~/Documents/Cline/Workflows/` |
| 本地安裝位置 | `.claude/commands/gsd/` | `.clinerules/workflows/` |
| Context 視窗狀態列 | 顯示使用量百分比 | 不支援 |
| 自動更新檢查 Hook | 每次 session 啟動時執行 | 不支援 |
| Context 監控 Hook | 視窗快滿時提醒 | 不支援 |
| 多 Agent 並行編排 | 原生 `Task()` 工具並行生成子 Agent | Cline 直接依序處理指令 |

### 關於多 Agent 編排

GSD 的設計圍繞 Claude Code 的 `Task` 工具，可以並行生成多個子 Agent，每個都有獨立的 200K context 視窗。Cline 目前沒有對等的原生機制。

實際使用上，Cline 的 Claude 模型會依照相同的工作流程指令產出相同的成果——只是循序而非並行執行。對大多數專案來說，這個差異感受不明顯。在計畫數量較多的大型階段，執行時間可能稍長。

> [!TIP]
> Cline 的 Subagents 功能（設定 → 功能 → Agent → Subagents）對研究密集型的階段有所幫助。在執行 `/gsd-plan-phase` 前可以先開啟此功能。

---

## 疑難排解

**安裝後 workflow 沒有出現？**

重新啟動 VS Code 或重新載入 Cline 擴充功能，讓它重新掃描 workflow 檔案。

確認 workflow 檔案已存在：
```bash
ls ~/Documents/Cline/Workflows/ | grep gsd-
```

本地安裝：
```bash
ls .clinerules/workflows/ | grep gsd-
```

**命令無法正常運作？**

在 Cline 中執行 `/gsd-help` 確認安裝是否正常。

重新安裝以更新到最新版本：
```bash
npx get-shit-done-cc@latest --cline --global
```

**自訂安裝路徑？**

使用 `--config-dir` 指定非預設的根目錄：
```bash
npx get-shit-done-cc --cline --global --config-dir ~/my-cline-config
# Workflows 會安裝到 ~/my-cline-config/Workflows/
```

---

完整命令參考和設定選項請參閱 [User Guide](USER-GUIDE.md)。

加入社群：**https://discord.gg/gsd**
