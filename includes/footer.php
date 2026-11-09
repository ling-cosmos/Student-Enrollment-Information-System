<?php
// includes/footer.php
// Closes the layout opened by header.php
require_once dirname(__DIR__) . '/includes/chatbot_widget.php';
?>
</main>
</div><!-- end .seis-body-wrap -->

<footer class="seis-footer">
    &copy; <?= date('Y') ?> <?= APP_NAME ?> &mdash; v<?= APP_VERSION ?>
</footer>

<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script>
<script src="<?= BASE_URL ?>/assets/js/main.js"></script>
<script src="<?= BASE_URL ?>/assets/js/chatbot.js"></script>
</body>
</html>
