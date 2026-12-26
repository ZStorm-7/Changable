# Contributing

Bug reports and small pull requests are welcome.

**Report a missed or wrong change.** This is the most useful thing you can send: the file before, the file after, what Keep My Ideas said, and what you expected. Replace anything private first.

**Run the tests.**

```bash
python3 -m unittest discover -s tests
```

The panel tests need Claude Code:

```bash
claude plugin test .
```

The checker in `scripts/` uses only Python's standard library. Please keep it that way.
