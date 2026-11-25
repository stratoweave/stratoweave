.PHONY: build
build:
	acton build $(DEP_OVERRIDES) $(TARGET)

.PHONY: build-ldep
build-ldep:
	$(MAKE) build DEP_OVERRIDES="--dep yang=../acton-yang --dep http_router=../http-router --dep actmf=../actmf"

.PHONY: build-linux-x86_64
build-linux-x86_64:
	$(MAKE) build TARGET="--target x86_64-linux-gnu.2.27"

.PHONY: build-linux-aarch64
build-linux-aarch64:
	$(MAKE) build TARGET="--target aarch64-linux-gnu.2.27"

.PHONY: build-macos-aarch64
build-macos-aarch64:
	$(MAKE) build TARGET="--target aarch64-macos"

.PHONY: test
test:
	acton test $(DEP_OVERRIDES)

.PHONY: test-ldep
test-ldep:
	$(MAKE) test DEP_OVERRIDES="--dep yang=../acton-yang --dep http_router=../http-router --dep actmf=../actmf"

.PHONY: pkg-upgrade
pkg-upgrade:
	acton pkg upgrade
	cd gen_adata && acton pkg upgrade
	cd minisys && acton pkg upgrade
	cd minisys/gen && acton pkg upgrade

.PHONY: check-dep-consistency
check-dep-consistency:
	@python3 scripts/check_dep_consistency.py

.PHONY: test-mini
test-mini: check-mini-is-up-to-date
	cd minisys && acton test
	bash minisys/test/test_persistence_restart.sh
	bash minisys/test/test_image_upload.sh

.PHONY: test-mini-ldep
test-mini-ldep: check-mini-is-up-to-date
	cd minisys && acton test --dep yang=../../acton-yang --dep http_router=../../http-router --dep actmf=../../actmf
	ACTON_BUILD_ARGS="--dep yang=../acton-yang --dep http_router=../http-router --dep actmf=../actmf" bash minisys/test/test_persistence_restart.sh
	ACTON_BUILD_ARGS="--dep yang=../acton-yang --dep http_router=../http-router --dep actmf=../actmf" bash minisys/test/test_image_upload.sh

.PHONY: check-mini-is-up-to-date
check-mini-is-up-to-date:
	$(MAKE) gen-mini
	git diff --exit-code

.PHONY: build-mini
build-mini:
	cd minisys && acton build

.PHONY: build-mini-ldep
build-mini-ldep:
	cd minisys && acton build --dep yang=../../acton-yang --dep http_router=../../http-router --dep actmf=../../actmf

.PHONY: gen-mini
gen-mini:
	cd minisys/gen && acton build && out/bin/gen

.PHONY: gen-mini-ldep
gen-mini-ldep:
	cd minisys/gen && acton build --dep yang=../../../acton-yang --dep http_router=../../../http-router --dep actmf=../../../actmf && out/bin/gen
