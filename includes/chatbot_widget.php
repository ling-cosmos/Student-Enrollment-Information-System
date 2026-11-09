<?php if (!empty($_SESSION['user_id'])): ?>
<div class="chatbot-widget"
     data-chatbot
     data-endpoint="<?= BASE_URL ?>/handlers/chatbot_handler.php"
     data-csrf-token="<?= csrfToken() ?>">
  <button type="button" class="chatbot-launcher" data-chatbot-open aria-expanded="false" aria-controls="seisChatbotPanel">
    <i class="bi bi-chat-dots-fill" aria-hidden="true"></i>
    <span>Ask SEIS</span>
  </button>

  <section class="chatbot-panel" id="seisChatbotPanel" role="dialog" aria-modal="false" aria-labelledby="chatbotTitle" hidden>
    <header class="chatbot-header">
      <div class="chatbot-brand-icon"><i class="bi bi-mortarboard-fill" aria-hidden="true"></i></div>
      <div>
        <h2 id="chatbotTitle">SEIS Assistant</h2>
        <p><span class="chatbot-status-dot" aria-hidden="true"></span> Read-only · records stay unchanged</p>
      </div>
      <button type="button" class="chatbot-close" data-chatbot-close aria-label="Close SEIS Assistant">
        <i class="bi bi-x-lg" aria-hidden="true"></i>
      </button>
    </header>

    <div class="chatbot-messages" data-chatbot-messages role="log" aria-live="polite" aria-relevant="additions">
      <div class="chatbot-message chatbot-message-assistant">
        <div class="chatbot-message-label">SEIS Assistant</div>
        <p>Hello! Ask me about enrollment, students, courses, capacity, or where to find something in SEIS.</p>
      </div>
    </div>

    <div class="chatbot-suggestions" data-chatbot-suggestions aria-label="Suggested questions">
      <button type="button" data-chatbot-prompt="Show enrollment summary">Enrollment summary</button>
      <button type="button" data-chatbot-prompt="Which courses are almost full?">Capacity warnings</button>
      <button type="button" data-chatbot-prompt="What can you do?">What can you do?</button>
    </div>

    <form class="chatbot-form" data-chatbot-form>
      <label class="visually-hidden" for="chatbotInput">Ask the SEIS Assistant</label>
      <textarea id="chatbotInput" data-chatbot-input rows="1" maxlength="300" placeholder="Ask a read-only question…" required></textarea>
      <button type="submit" data-chatbot-send aria-label="Send question">
        <i class="bi bi-send-fill" aria-hidden="true"></i>
      </button>
    </form>
    <p class="chatbot-privacy"><i class="bi bi-shield-check" aria-hidden="true"></i> Uses approved local queries only. Do not enter passwords.</p>
  </section>
</div>
<?php endif; ?>
