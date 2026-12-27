// Tracks preview tabs/windows opened from Doc Store so they can be auto-closed on logout
const openedDocWindows = new Set();

export function openTrackedDocWindow(url) {
  // Prune already-closed window references
  openedDocWindows.forEach((win) => {
    try {
      if (!win || win.closed) {
        openedDocWindows.delete(win);
      }
    } catch {
      openedDocWindows.delete(win);
    }
  });

  const win = window.open(url, '_blank');
  if (win) {
    openedDocWindows.add(win);
  }
  return win;
}

export function closeAllTrackedDocWindows() {
  openedDocWindows.forEach((win) => {
    try {
      if (win && !win.closed) {
        win.close();
      }
    } catch {
      // Ignore errors for already-closed or restricted windows
    }
  });
  openedDocWindows.clear();
}
