# Third-party notices

This project declares no npm runtime or development dependencies.

No third-party libraries, models, textures, animation files
or external shader packages are bundled.

The geometry, test textures and workloads are generated locally.

Python, Node.js and compatible browsers are separately installed
tools. They are not redistributed by this project.

WebGPU and WebGL 2 are accessed through standard browser APIs.

The repository owner must independently confirm rights to
license all contributed source code under the MIT license.


## Hosted CI tools

The workflow references these separately hosted actions:

- actions/checkout v7.0.1, MIT.
  Commit: 3d3c42e5aac5ba805825da76410c181273ba90b1
  https://github.com/actions/checkout/blob/v7.0.1/LICENSE

- actions/setup-node v7.1.0, MIT.
  Commit: 949feb2413d6458794dcd2491c4babbbce0c15c1
  https://github.com/actions/setup-node/blob/v7.1.0/LICENSE

They are not bundled with the benchmark and are not
application runtime dependencies.

Their own third-party notices and transitive dependencies
remain subject to upstream licensing and release review.
