# React 19 and Solid 2 baseline

`@spectrals/react` requires React and React DOM 19. `@spectrals/solid` requires Solid 2
and `@solidjs/web` 2. The playgrounds use the same major versions as their adapters. This
updates the version support in [React and Solid bindings](react-and-solid-bindings.md) and
follows the [Solid 2 migration](solid-2-bindings.md).

React controls and plot roots accept `ref` as a prop. Components that exposed a ref
continue to pass it to the same DOM element. Plot roots also run the cleanup returned by a
ref callback.
[React 19 ref behavior](https://react.dev/blog/2024/12/05/react-19#ref-as-a-prop)
