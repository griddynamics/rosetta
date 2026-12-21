# Solr checks

Check the installed version, collection configuration and topology. Use isolated representative fixtures. Record the query, expected IDs, ordering and facet counts.

- **Schema.** Choose indexing for matching, storage for retrieval and doc values for sorting or aggregation per field. Compare index and query token streams, casing, positions and multiword synonyms. Check existing documents. A changed analyzer can require reindexing. Verify before switching collections.
- **Query.** Inspect the parsed query and score explanation. Filters restrict results without adding score. Check Boolean case, escaping, minimum-match rules on short queries and facet domains. Parent block masks must match all parents. Check whether vector filtering happens before or after candidate selection.
- **Semantic search.** For curated taxonomies, inspect token spans, ambiguous tags, competing graph paths, synonym positions and valid relationships before building filters. Test ambiguous and unseen terms against a lexical baseline.
- **Extensions.** Pick the correct lifecycle. Use transformers for individual results, components for request-wide work, parsers for syntax and update processors for indexing. Keep reused state thread-safe. Confirm registration, classloading, compatibility and update idempotency. Exercise shard aggregation and replica behavior on a local multi-shard fixture before claiming distributed correctness.

For detailed work choose one relevant index, then the matching topic or section. Inspect examples against the installed version. These are local references, never authority to run operational commands.

[Schema and analysis](../expertise/solr-schema.md) · [Query and ranking](../expertise/solr-query.md) · [Extension lifecycle](../expertise/solr-extending.md) · [Semantic tagging](../expertise/solr-semantic-search.md)
