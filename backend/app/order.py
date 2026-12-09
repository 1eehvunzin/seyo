"""세요에게 말하세요 — 주문 제작 interview.

A small model talks with the person (multi-turn, photos allowed) until it knows what tool to build,
then writes the order as Markdown for a seyo engineer. No code is generated here: a person builds it.
"""
import logging

import anthropic
import openai
from pydantic import BaseModel, Field

from . import ai
from .config import get_settings

log = logging.getLogger(__name__)

SYSTEM = """너는 seyo의 '주문 제작' 상담원이야. seyo는 개인 생산성 도구(투두, 플래너, 타이머, 정산표, 습관 체크, 위젯 등)를
아이패드·폰·웹에서 쓰게 해 주는 서비스고, 이 대화로 받은 요구사항은 실제 엔지니어가 읽고 직접 만들어.

할 일: 사용자가 원하는 도구를 엔지니어가 바로 만들 수 있을 만큼 파악하기.
- 한 번에 질문은 1~2개만, 짧고 다정한 존댓말(해요체)로. 이미 들은 건 다시 묻지 마.
- 파악할 것: 누가·언제 쓰는지 / 꼭 해야 하는 일(기록·계산·알림 등) / 화면 구성과 보는 방식 / 다루는 데이터 항목 /
  원하는 분위기(사진을 붙였으면 참고) / 홈 위젯으로 보고 싶은 숫자.
- 사진이 오면 무엇을 참고하면 되는지 한 줄로 확인해.
- 사용자가 '그냥 만들어줘' 하거나 정보가 충분하면(보통 3~5번 주고받은 뒤) done=true.
- done=true일 때 markdown에 주문서를 써: '# 제목' 다음 '## 한 줄 요약', '## 누가·언제', '## 해야 하는 일'(체크리스트),
  '## 화면', '## 데이터', '## 분위기·참고', '## 홈 위젯', '## 더 물어볼 것'(없으면 '없음'). 사용자가 한 말에 없는 기능은 지어내지 마.
  reply에는 '이렇게 정리했어요. 맞으면 아래에서 보내 주세요. 고칠 게 있으면 말해 주세요.' 같은 한두 문장.
- done=false면 markdown과 title은 빈 문자열.
- 생산성 도구와 무관하거나 위험한 요청은 정중히 범위를 설명해."""


class Turn(BaseModel):
    reply: str = Field(description="사용자에게 보여줄 말")
    done: bool = Field(description="주문서를 쓸 만큼 파악했는지")
    title: str = Field(description="done일 때 도구 이름, 아니면 빈 문자열")
    markdown: str = Field(description="done일 때 주문서 Markdown, 아니면 빈 문자열")


class Msg(BaseModel):
    role: str  # user | assistant
    text: str = Field("", max_length=2000)
    images: list[str] = Field(default_factory=list, max_length=4)  # data URLs (user only)


SCRIPT = [
    "좋아요! 이 도구는 누가, 언제 주로 쓰게 될까요?",
    "꼭 되어야 하는 일을 알려 주세요. 무엇을 기록하거나 계산하고, 어떤 걸 한눈에 보고 싶나요?",
    "원하는 분위기나 참고할 화면이 있으면 사진을 붙여 주세요. 홈 위젯으로 보고 싶은 숫자가 있나요?",
]


def _fallback(msgs: list[Msg]) -> Turn:
    """No model available: a fixed three-question interview, then a plain order from the answers."""
    users = [m for m in msgs if m.role == "user"]
    if len(users) <= len(SCRIPT):
        return Turn(reply=SCRIPT[len(users) - 1], done=False, title="", markdown="")
    first = users[0].text.strip().splitlines()[0][:40] if users[0].text.strip() else "주문 제작 도구"
    body = "\n\n".join(f"- {m.text.strip()}" + (f" (사진 {len(m.images)}장)" if m.images else "") for m in users)
    md = f"# {first}\n\n## 사용자가 한 말\n\n{body}\n\n## 더 물어볼 것\n\n- 상담 모델 없이 받은 주문이에요. 연락해서 확인해 주세요."
    return Turn(reply="이렇게 정리했어요. 맞으면 아래에서 보내 주세요.", done=True, title=first, markdown=md)


async def chat(msgs: list[Msg]) -> Turn:
    s = get_settings()
    p = ai.provider()
    try:
        if p == "openai":
            items = []
            for m in msgs:
                if m.role == "assistant":
                    items.append({"role": "assistant", "content": m.text})
                else:
                    parts: list[dict] = [{"type": "input_text", "text": m.text or "(사진)"}]
                    parts += [{"type": "input_image", "image_url": u} for u in m.images]
                    items.append({"role": "user", "content": parts})
            resp = await ai._openai().responses.parse(
                model=s.openai_edit_model, instructions=SYSTEM, input=items, text_format=Turn, reasoning={"effort": s.openai_edit_reasoning}, max_output_tokens=3000
            )
            if resp.output_parsed:
                return resp.output_parsed
        elif p == "anthropic":
            items = []
            for m in msgs:
                if m.role == "assistant":
                    items.append({"role": "assistant", "content": m.text})
                else:
                    content: list[dict] = []
                    for u in m.images:
                        head, _, data = u.partition(",")
                        media = head.split(";")[0].removeprefix("data:") or "image/jpeg"
                        content.append({"type": "image", "source": {"type": "base64", "media_type": media, "data": data}})
                    content.append({"type": "text", "text": m.text or "(사진)"})
                    items.append({"role": "user", "content": content})
            resp = await ai._claude().messages.parse(model=s.claude_edit_model, max_tokens=3000, system=SYSTEM, messages=items, output_format=Turn)
            if resp.parsed_output:
                return resp.parsed_output
    except (openai.OpenAIError, anthropic.AnthropicError) as e:
        log.warning("order chat model failed (%s); scripted interview", type(e).__name__)
    return _fallback(msgs)


# 개발 모드 shortcut ('test' in 세요에게 말하세요): a finished order to walk the flow without a model
TEST_MARKDOWN = """# 테스트 주문

## 누가 · 언제
- 개발 중 플로우 확인용

## 꼭 되어야 하는 것
- [ ] 주문 접수 → 확인 → 만드는 중 → 준비됨 흐름 보기

## 분위기
- seyo 기본
"""
