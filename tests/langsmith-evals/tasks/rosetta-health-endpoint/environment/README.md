This task has no Dockerfile. Its environment is the LangSmith sandbox snapshot named in
`job.yaml` (`environment.kwargs.snapshot_name`), built by `snapshot/build_snapshot.py`,
plus a Git mount of the Rosetta repository at the ref under test.
