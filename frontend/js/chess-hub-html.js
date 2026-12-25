/* ============================================================
   Injects the full ZBS Chess Hub modal markup into the page
   ============================================================ */
(function () {
'use strict';
if (document.getElementById('chessHubModal')) return; // already present

const html = `
<div class="chess-hub-modal" id="chessHubModal" role="dialog" aria-modal="true" hidden>
  <div class="chess-hub-container">
    <header class="chess-hub-header">
      <div class="chess-hub-header-title">
        <i class="fas fa-chess-knight"></i>
        <span id="chessHubTitle">ZBS · Tournaments</span>
        <span class="chess-hub-badge">LIVE</span>
      </div>
      <button class="window-close-btn" data-action="closeChessHub" aria-label="Close">&times;</button>
    </header>

    <div class="chess-hub-tabs" role="tablist">
      <button class="chess-hub-tab active" data-chess-tab="lobby"><i class="fas fa-trophy"></i> Lobby</button>
      <button class="chess-hub-tab" data-chess-tab="create"><i class="fas fa-plus-circle"></i> Create</button>
      <button class="chess-hub-tab" data-chess-tab="join"><i class="fas fa-sign-in-alt"></i> Join</button>
      <button class="chess-hub-tab" data-chess-tab="mine"><i class="fas fa-chart-pie"></i> My Tournaments</button>
      <button class="chess-hub-tab" data-chess-tab="wallet"><i class="fas fa-wallet"></i> Wallet</button>
      <button class="chess-hub-tab" data-chess-tab="play"><i class="fas fa-chess-board"></i> Play</button>
      <button class="chess-hub-tab" data-chess-tab="puzzles"><i class="fas fa-puzzle-piece"></i> Puzzles</button>
      <button class="chess-hub-tab" data-chess-tab="tools"><i class="fas fa-tools"></i> Analysis</button>
    </div>

    <div class="chess-hub-banner" id="chessTournamentBanner" hidden>
      <div class="chess-hub-banner-left">
        <span class="chess-hub-banner-label"><i class="fas fa-bolt"></i> LIVE MATCH</span>
        <div class="chess-hub-banner-info">
          <span>Opponent: <strong class="tb-opponent">—</strong></span>
          <span>Colour: <strong class="tb-color">—</strong></span>
          <span>Round: <strong class="tb-round">—</strong></span>
        </div>
      </div>
      <button class="chess-hub-banner-btn" id="chessBannerPlayBtn"><i class="fas fa-play"></i> Go to board</button>
    </div>

    <div class="chess-hub-content">

      <!-- LOBBY -->
      <div class="chess-hub-panel active" data-chess-panel="lobby">
        <div class="chess-hub-toolbar">
          <select id="chessFilterFormat">
            <option value="">All formats</option>
            <option value="bullet">Bullet</option>
            <option value="blitz">Blitz</option>
            <option value="classical">Classical</option>
          </select>
          <select id="chessFilterFee">
            <option value="">Any fee</option>
            <option value="free">Free</option>
            <option value="low">≤ 50</option>
            <option value="mid">51–200</option>
            <option value="high">&gt; 200</option>
          </select>
          <select id="chessFilterStatus">
            <option value="all">Any status</option>
            <option value="registering">Registering</option>
            <option value="active">Active</option>
            <option value="finished">Finished</option>
          </select>
          <button class="chess-hub-btn ghost" id="chessRefreshBtn"><i class="fas fa-rotate"></i> Refresh</button>
        </div>
        <div class="chess-hub-grid" id="chessTournamentGrid"></div>
        <p class="chess-hub-empty" id="chessLobbyEmpty" hidden><i class="fas fa-chess-board"></i>No tournaments match your filters.</p>
      </div>

      <!-- CREATE -->
      <div class="chess-hub-panel" data-chess-panel="create">
        <form id="chessCreateForm" class="chess-hub-form" novalidate>
          <div class="chess-hub-form-row">
            <div class="chess-hub-field">
              <label for="chessName">Tournament Name <span class="req">*</span></label>
              <input id="chessName" type="text" maxlength="120" placeholder="e.g. Lusaka Blitz Open" required>
            </div>
            <div class="chess-hub-field">
              <label for="chessFormat">Format</label>
              <select id="chessFormat">
                <option value="blitz">Blitz (3+2)</option>
                <option value="bullet">Bullet (1+0)</option>
                <option value="classical">Classical (15+10)</option>
              </select>
            </div>
          </div>
          <div class="chess-hub-form-row">
            <div class="chess-hub-field">
              <label for="chessMaxPlayers">Max players</label>
              <input id="chessMaxPlayers" type="number" min="2" max="64" value="16">
            </div>
            <div class="chess-hub-field">
              <label for="chessEntryFee">Entry fee (ZMW)</label>
              <input id="chessEntryFee" type="number" min="0" step="0.01" value="20">
            </div>
          </div>
          <div class="chess-hub-form-row">
            <div class="chess-hub-field">
              <label for="chessPrizeStructure">Prize structure</label>
              <select id="chessPrizeStructure">
                <option value="top3-50-30-20">Top 3 — 50/30/20</option>
                <option value="top3-60-25-15">Top 3 — 60/25/15</option>
                <option value="top5">Top 5 — 40/25/15/10/10</option>
                <option value="winner-takes-all">Winner takes all</option>
              </select>
            </div>
            <div class="chess-hub-field">
              <label for="chessRounds">Rounds</label>
              <input id="chessRounds" type="number" min="1" max="20" value="5">
            </div>
          </div>
          <div class="chess-hub-form-row">
            <div class="chess-hub-field">
              <label for="chessStartTime">Start time</label>
              <input id="chessStartTime" type="datetime-local">
            </div>
            <div class="chess-hub-field">
              <label for="chessPrivacy">Privacy</label>
              <select id="chessPrivacy">
                <option value="public">Public</option>
                <option value="private">Private</option>
              </select>
            </div>
          </div>
          <div class="chess-hub-field" id="chessPasswordRow" hidden>
            <label for="chessPassword">Password</label>
            <input id="chessPassword" type="text">
          </div>
          <div class="chess-hub-prize-preview" id="chessPrizePreview"></div>
          <div class="chess-hub-form-actions">
            <button class="chess-hub-btn primary" type="submit"><i class="fas fa-plus"></i> Create tournament</button>
            <button class="chess-hub-btn ghost" type="reset"><i class="fas fa-undo"></i> Reset</button>
          </div>
          <div class="chess-hub-status" id="chessCreateStatus" hidden></div>
        </form>
      </div>

      <!-- JOIN -->
      <div class="chess-hub-panel" data-chess-panel="join">
        <div class="chess-hub-field">
          <label for="chessJoinCode">Join code or share link</label>
          <input id="chessJoinCode" placeholder="T-XXXXXX or full URL">
        </div>
        <div class="chess-hub-form-actions">
          <button class="chess-hub-btn primary" id="chessJoinBtn"><i class="fas fa-sign-in-alt"></i> Join tournament</button>
        </div>
        <hr class="chess-hub-hr">
        <div class="chess-hub-field">
          <label for="chessShareLink">Your share link</label>
          <input id="chessShareLink" readonly>
        </div>
        <div class="chess-hub-form-actions">
          <button class="chess-hub-btn ghost" id="chessCopyLinkBtn"><i class="fas fa-copy"></i> Copy link</button>
        </div>
      </div>

      <!-- MINE -->
      <div class="chess-hub-panel" data-chess-panel="mine">
        <div class="chess-hub-stats-row">
          <div class="chess-hub-stat-card"><p>Active</p><strong id="chessMyActive">0</strong></div>
          <div class="chess-hub-stat-card"><p>Completed</p><strong id="chessMyCompleted">0</strong></div>
          <div class="chess-hub-stat-card"><p>Winnings</p><strong id="chessMyWinnings">ZMW 0.00</strong></div>
        </div>
        <div class="chess-hub-grid" id="chessMyList"></div>
        <p class="chess-hub-empty" id="chessMyEmpty" hidden><i class="fas fa-trophy"></i>You haven't joined any tournaments yet.</p>
      </div>

      <!-- WALLET -->
      <div class="chess-hub-panel" data-chess-panel="wallet">
        <div class="chess-hub-wallet-balance">
          <span>Chess wallet balance</span>
          <strong id="chessWalletBalance">ZMW 0.00</strong>
          <button class="chess-hub-btn primary" data-action="openWalletDeposit"><i class="fas fa-plus"></i> Deposit</button>
        </div>
        <table class="chess-hub-tx-table">
          <thead><tr><th>Date</th><th>Type</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody id="chessTxBody"></tbody>
        </table>
        <p class="chess-hub-empty" id="chessTxEmpty" hidden><i class="fas fa-receipt"></i>No transactions yet.</p>
      </div>

      <!-- PLAY -->
      <div class="chess-hub-panel" data-chess-panel="play">
        <div class="chess-hub-play-layout">
          <div class="chess-hub-play-board">
            <div class="chess-hub-player-row">
              <div class="chess-hub-player"><span class="chess-hub-dot black"></span><span id="chessBlackName">Black</span></div>
              <div class="chess-hub-turn" id="chessTurnLabel">White's Turn</div>
            </div>
            <div class="chess-hub-board-wrap">
              <div class="chess-hub-board" id="chessBoard" aria-label="Chess board"></div>
              <div class="chess-hub-game-over" id="chessGameOver" hidden>
                <div id="chessGameOverText">Game over</div>
                <div class="chess-hub-game-over-sub" id="chessGameOverSub"></div>
              </div>
            </div>
            <div class="chess-hub-player-row">
              <div class="chess-hub-player"><span class="chess-hub-dot white"></span><span id="chessWhiteName">White</span></div>
              <div class="chess-hub-controls">
                <button class="chess-hub-btn ghost" id="chessFlipBtn"><i class="fas fa-rotate"></i> Flip</button>
                <button class="chess-hub-btn ghost" id="chessCopyFenBtn"><i class="fas fa-copy"></i> FEN</button>
                <button class="chess-hub-btn ghost" id="chessCopyPgnBtn"><i class="fas fa-file-export"></i> PGN</button>
              </div>
            </div>
            <div class="chess-hub-move-history" id="chessMoveHistory"><span class="chess-hub-muted">No moves yet</span></div>
          </div>

          <aside class="chess-hub-play-side">
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-users"></i> Match status</h4>
              <ul class="chess-hub-status-list">
                <li><span>Role</span><strong id="chessRoleLabel">Spectator</strong></li>
                <li><span>Room</span><strong id="chessRoomLabel">—</strong></li>
                <li><span>Round</span><strong id="chessRoundLabel">1</strong></li>
              </ul>
            </div>
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-door-open"></i> Casual room</h4>
              <label for="chessCasualRoom">Room name</label>
              <input id="chessCasualRoom" type="text" placeholder="e.g. lusaka-1">
              <button class="chess-hub-btn primary full" id="chessJoinCasualBtn"><i class="fas fa-sign-in-alt"></i> Join room</button>
            </div>
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-clock"></i> Clock</h4>
              <div class="chess-hub-clock-row">
                <span id="chessClockBlack">—</span>
                <span class="chess-hub-muted">vs</span>
                <span id="chessClockWhite">—</span>
              </div>
              <p class="chess-hub-muted small">Clocks sync when a tournament match starts.</p>
            </div>
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-shield-alt"></i> Fair play</h4>
              <p class="chess-hub-muted small">All tournament games are recorded. Cheating results in disqualification.</p>
            </div>
          </aside>
        </div>
      </div>

      <!-- PUZZLES -->
      <div class="chess-hub-panel" data-chess-panel="puzzles">
        <div class="chess-hub-play-layout">
          <div class="chess-hub-play-board">
            <div class="chess-hub-player-row">
              <div class="chess-hub-player"><span class="chess-hub-dot black"></span><span>Puzzle</span></div>
              <div class="chess-hub-turn" id="chessPuzzleProgress">1 / 10</div>
            </div>
            <div class="chess-hub-board-wrap">
              <div class="chess-hub-board" id="chessPuzzleBoard"></div>
            </div>
          </div>
          <aside class="chess-hub-play-side">
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-puzzle-piece"></i> Puzzle</h4>
              <p class="chess-hub-muted small" id="chessPuzzlePrompt">Find the best move.</p>
              <div style="display:flex;gap:.35rem;flex-wrap:wrap;margin-top:.5rem">
                <button class="chess-hub-btn ghost" id="chessPuzzleHintBtn"><i class="fas fa-lightbulb"></i> Hint</button>
                <button class="chess-hub-btn ghost" id="chessPuzzleSolutionBtn"><i class="fas fa-eye"></i> Solution</button>
                <button class="chess-hub-btn primary" id="chessPuzzleNextBtn"><i class="fas fa-forward"></i> Next</button>
              </div>
              <div id="chessPuzzleFeedback" class="mt"></div>
            </div>
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-chart-line"></i> Progress</h4>
              <ul class="chess-hub-status-list">
                <li><span>Solved</span><strong id="chessPuzzleSolved">0</strong></li>
                <li><span>Rating</span><strong id="chessPuzzleRating">1200</strong></li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      <!-- TOOLS -->
      <div class="chess-hub-panel" data-chess-panel="tools">
        <div class="chess-hub-play-layout">
          <div class="chess-hub-play-board">
            <div class="chess-hub-player-row">
              <div class="chess-hub-player"><span class="chess-hub-dot black"></span><span>Analysis</span></div>
              <div class="chess-hub-turn" id="chessToolTurn">White to move</div>
            </div>
            <div class="chess-hub-board-wrap">
              <div class="chess-hub-board" id="chessToolBoard"></div>
            </div>
            <div class="chess-hub-move-history" id="chessToolMoves"><span class="chess-hub-muted">No moves</span></div>
          </div>
          <aside class="chess-hub-play-side">
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-upload"></i> Import / Export</h4>
              <label for="chessFenInput">FEN</label>
              <input id="chessFenInput" type="text" placeholder="Paste FEN...">
              <button class="chess-hub-btn primary full" id="chessLoadFenBtn"><i class="fas fa-upload"></i> Load FEN</button>
              <button class="chess-hub-btn ghost full" id="chessCopyFenToolBtn" style="margin-top:.35rem"><i class="fas fa-copy"></i> Copy FEN</button>
              <label for="chessPgnInput" style="margin-top:.65rem">PGN</label>
              <textarea id="chessPgnInput" rows="3" placeholder="Paste PGN..."
                style="width:100%;padding:.55rem .7rem;background:var(--ch-bg4);
                       border:1px solid var(--ch-bd);border-radius:8px;color:var(--ch-tx);
                       font-size:.85rem;margin-bottom:.5rem"></textarea>
              <button class="chess-hub-btn primary full" id="chessLoadPgnBtn"><i class="fas fa-upload"></i> Load PGN</button>
            </div>
            <div class="chess-hub-side-card">
              <h4><i class="fas fa-undo"></i> Reset</h4>
              <button class="chess-hub-btn ghost full" id="chessToolResetBtn"><i class="fas fa-undo"></i> Reset board</button>
            </div>
          </aside>
        </div>
      </div>

    </div>

    <footer class="chess-hub-footer">
      <span class="chess-hub-footer-note"><i class="fas fa-shield-alt"></i> Powered by ZBS Chess engine · Fair-play rules apply.</span>
    </footer>
  </div>
</div>

<div class="chess-board-modal" id="chessBoardModal" role="dialog" aria-modal="true" hidden>
  <div class="chess-board-container">
    <header class="chess-board-header">
      <div class="chess-board-title"><i class="fas fa-chess-board"></i><span id="chessBoardTitle">Tournament Match</span></div>
      <div class="chess-board-timer" id="chessBoardTimer">10:00</div>
      <button class="window-close-btn" data-action="closeChessBoard" aria-label="Close">&times;</button>
    </header>
    <div class="chess-board-meta">
      <div class="chess-player-card white"><span class="chess-player-name" id="chessWhitePlayer">White</span><span class="chess-player-rating" id="chessWhiteRating">1200</span></div>
      <div class="chess-vs">VS</div>
      <div class="chess-player-card black"><span class="chess-player-name" id="chessBlackPlayer">Black</span><span class="chess-player-rating" id="chessBlackRating">1200</span></div>
    </div>
    <div class="chess-board-el"><div class="chess-hub-board" id="chessBoardEl"></div></div>
    <div class="chess-board-actions">
      <button class="chess-hub-btn ghost" id="chessResignBtn"><i class="fas fa-flag"></i> Resign</button>
      <button class="chess-hub-btn ghost" id="chessOfferDrawBtn"><i class="fas fa-handshake"></i> Offer Draw</button>
    </div>
    <div class="chess-board-log" id="chessBoardLog">Waiting for game to start…</div>
  </div>
</div>
`;

document.body.insertAdjacentHTML('beforeend', html);
})();
