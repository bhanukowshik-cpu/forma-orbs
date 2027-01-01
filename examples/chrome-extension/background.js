// Nothing is added to a page until you click. Click again to close it.
chrome.action.onClicked.addListener(async (tab) => {
  const target = { tabId: tab.id };
  try {
    const [{ result: there }] = await chrome.scripting.executeScript({ target, func: () => !!globalThis.Forma });
    if (!there) await chrome.scripting.executeScript({ target, files: ['forma-orbs.js'] });
    await chrome.scripting.executeScript({ target, files: ['aloud.js'] });
  } catch { chrome.action.setTitle({ tabId: tab.id, title: "Chrome doesn't let extensions read this page" }); }
});
