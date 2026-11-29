---
title: Typed frontmatter
description: The blog plugin checks the frontmatter of each post.
date: 2026-11-16
tags: [Content, Schema]
authors: [fuma, guest]
---

The blog plugin declares `tags`, `authors` and `image`, so the collection needs no schema of its own. A tag that isn't in a list fails the build, and each tag has its page under `/blog/tags`.
