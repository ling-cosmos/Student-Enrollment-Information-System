(function () {
    'use strict';

    const widget = document.querySelector('[data-chatbot]');
    if (!widget) return;

    const launcher = widget.querySelector('[data-chatbot-open]');
    const panel = widget.querySelector('.chatbot-panel');
    const closeButton = widget.querySelector('[data-chatbot-close]');
    const messages = widget.querySelector('[data-chatbot-messages]');
    const suggestions = widget.querySelector('[data-chatbot-suggestions]');
    const form = widget.querySelector('[data-chatbot-form]');
    const input = widget.querySelector('[data-chatbot-input]');
    const sendButton = widget.querySelector('[data-chatbot-send]');
    let sending = false;

    function setOpen(open) {
        panel.hidden = !open;
        launcher.setAttribute('aria-expanded', String(open));
        launcher.classList.toggle('is-hidden', open);
        if (open) input.focus();
        else launcher.focus();
    }

    function addMessage(kind, text, links) {
        const message = document.createElement('div');
        message.className = 'chatbot-message chatbot-message-' + kind;

        const label = document.createElement('div');
        label.className = 'chatbot-message-label';
        label.textContent = kind === 'assistant' ? 'SEIS Assistant' : 'You';

        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        message.append(label, paragraph);

        if (Array.isArray(links) && links.length) {
            const actions = document.createElement('div');
            actions.className = 'chatbot-message-actions';
            links.forEach(function (link) {
                if (!link || typeof link.label !== 'string' || typeof link.url !== 'string') return;
                const anchor = document.createElement('a');
                anchor.textContent = link.label;
                anchor.href = link.url;
                actions.appendChild(anchor);
            });
            message.appendChild(actions);
        }
        messages.appendChild(message);
        messages.scrollTop = messages.scrollHeight;
    }

    function renderSuggestions(items) {
        if (!Array.isArray(items) || !items.length) return;
        suggestions.replaceChildren();
        items.slice(0, 3).forEach(function (item) {
            if (typeof item !== 'string') return;
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.chatbotPrompt = item;
            button.textContent = item;
            suggestions.appendChild(button);
        });
    }

    async function ask(question) {
        if (sending) return;
        const cleanQuestion = question.trim();
        if (!cleanQuestion) return;
        sending = true;
        sendButton.disabled = true;
        form.setAttribute('aria-busy', 'true');
        addMessage('user', cleanQuestion);
        input.value = '';

        try {
            const response = await fetch(widget.dataset.endpoint, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': widget.dataset.csrfToken
                },
                body: JSON.stringify({ message: cleanQuestion })
            });
            const payload = await response.json().catch(function () { return {}; });
            if (!response.ok) throw new Error(payload.error || 'The assistant could not answer that question.');
            addMessage('assistant', payload.reply, payload.links);
            renderSuggestions(payload.suggestions);
        } catch (error) {
            addMessage('error', error.message || 'The assistant is temporarily unavailable.');
        } finally {
            sending = false;
            sendButton.disabled = false;
            form.removeAttribute('aria-busy');
            input.focus();
        }
    }

    launcher.addEventListener('click', function () { setOpen(true); });
    closeButton.addEventListener('click', function () { setOpen(false); });
    form.addEventListener('submit', function (event) {
        event.preventDefault();
        ask(input.value);
    });
    suggestions.addEventListener('click', function (event) {
        const button = event.target.closest('[data-chatbot-prompt]');
        if (button) ask(button.dataset.chatbotPrompt || '');
    });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            form.requestSubmit();
        }
    });
    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && !panel.hidden) setOpen(false);
    });
})();
