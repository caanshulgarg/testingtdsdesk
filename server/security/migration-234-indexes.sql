-- migration-234: its index, one statement per line, for tools/apply_concurrent_indexes.py (BEFORE
-- migration-234-db-retention.sql itself; see its header). Built CONCURRENTLY, checked valid.
create index concurrently if not exists client_book_items_history_replaced_at on public.client_book_items_history (replaced_at);
