<template>
  <div class="yacht-celebration" role="status" aria-label="요트 달성">
    <div class="yacht-wave" />
    <div class="yacht-wave second" />
    <span
      v-for="n in 24"
      :key="n"
      class="yacht-spark"
      :style="{
        '--angle': `${n * 137.5}deg`,
        '--distance': `${65 + (n % 5) * 22}px`,
        '--delay': `${(n % 4) * 45}ms`,
      }"
    />
    <svg class="yacht-emblem" viewBox="0 0 86 72" aria-hidden="true">
      <path d="M40 4v44H9zM46 15v33h26zM6 54h73L65 68H23z" />
    </svg>
  </div>
</template>
