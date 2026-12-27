import { MenuBackgroundRenderer } from "./MenuBackgroundRenderer";

export class MainMenuUI {
  private bgRenderer: MenuBackgroundRenderer | null = null;
  private onStartGameCallback:
    | ((mode: "single" | "multi" | "stream", inviteCode?: string) => void)
    | null = null;

  constructor() {
    this.initDOM();
  }

  private initDOM() {
    const btnSinglePlayer = document.getElementById("btn-menu-singleplayer");
    const btnMultiplayer = document.getElementById("btn-menu-multiplayer");
    const modalMultiplayer = document.getElementById("modal-multiplayer");
    const btnCloseMultiplayer = document.getElementById("btn-close-multiplayer");
    const btnHostGame = document.getElementById("btn-host-game");
    const btnJoinGame = document.getElementById("btn-join-game");
    const inviteCodeInput = document.getElementById("invite-code-input") as HTMLInputElement | null;

    // Pre-fill invite code if launched with ?join=ABCDE
    const params = new URLSearchParams(window.location.search);
    const urlJoin = params.get("join");
    if (urlJoin && inviteCodeInput) {
      inviteCodeInput.value = urlJoin.trim().toUpperCase();
    }

    // Single Player
    btnSinglePlayer?.addEventListener("click", () => {
      this.hideMenu();
      if (this.onStartGameCallback) this.onStartGameCallback("single");
    });

    // Multiplayer Modal
    btnMultiplayer?.addEventListener("click", () => {
      modalMultiplayer?.classList.remove("hidden");
    });
    btnCloseMultiplayer?.addEventListener("click", () => {
      modalMultiplayer?.classList.add("hidden");
    });

    btnHostGame?.addEventListener("click", () => {
      this.hideMenu();
      if (this.onStartGameCallback) this.onStartGameCallback("multi");
    });

    btnJoinGame?.addEventListener("click", () => {
      const code = inviteCodeInput?.value.trim() ?? "";
      const err = document.getElementById("join-error-text");
      if (code) {
        if (err) err.style.display = "none";
        this.hideMenu();
        if (this.onStartGameCallback) this.onStartGameCallback("multi", code);
      } else {
        if (err) {
          err.style.display = "block";
          err.innerText = "Please enter an Invite Code.";
        }
      }
    });
  }

  public showMenu(shared?: { world: any; entities: any }) {
    const menuEl = document.getElementById("main-menu");
    menuEl?.classList.remove("hidden");

    // Start live V2 world background behind loading overlay and menu
    if (!this.bgRenderer) {
      this.bgRenderer = new MenuBackgroundRenderer("main-menu-bg-container", shared);
    }
  }

  public hideMenu() {
    const menuEl = document.getElementById("main-menu");
    menuEl?.classList.add("hidden");

    if (this.bgRenderer) {
      this.bgRenderer.destroy();
      this.bgRenderer = null;
    }
  }

  public setOnStartGame(
    callback: (mode: "single" | "multi" | "stream", inviteCode?: string) => void,
  ) {
    this.onStartGameCallback = callback;
  }
}
