// Small helpers for showing input problems next to the field they belong to.
(function () {
    function fieldError(id, message) {
        const el = document.getElementById('err-' + id);
        if (el) {
            el.textContent = message || '';
            el.hidden = !message;
        }
        const input = document.getElementById(id);
        if (input) input.classList.toggle('invalid', !!message);
    }

    // Shows "23 / 59" under a box and turns it red when over the limit.
    function liveCounter(id, max, valueOf) {
        const input = document.getElementById(id);
        const el = document.getElementById('count-' + id);
        if (!input || !el) return;
        const update = () => {
            const n = Validation.length(valueOf ? valueOf(input.value) : input.value);
            el.textContent = `${n} / ${max}`;
            el.classList.toggle('over', n > max);
        };
        input.addEventListener('input', update);
        update();
        return update;
    }

    window.FormChecks = {fieldError, liveCounter};
})();
